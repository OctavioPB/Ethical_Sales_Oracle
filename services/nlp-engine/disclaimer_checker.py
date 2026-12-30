"""
Missing disclaimer detector.

For each DisclaimerRule that applies to the call, checks whether the agent said ANY
required_phrase. If not → emit a MISSING_DISCLAIMER RiskEvent.

A phrase does not count as the warning when its sentence denies or skips it ("you do
not need independent advice"), per the rule's denied_by and denied_after patterns. The
warning still counts if the agent also gives it properly elsewhere in the call.

A rule applies when any of these is true:
  - it has no applies_when patterns
  - one of its applies_when patterns matches something said on the call
  - the call contains a prohibited phrase or pressure tactic
  - the transcript is empty, so there is no evidence the call was harmless

Runs once per call (after all utterances are available), not per utterance.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from risk_types import DisclaimerRuleDefinition, DisclaimerRuleSet, RiskEvent
from rule_loader import load_all_rules
from sentence_context import sentence_context


class DisclaimerChecker:
    """
    Loads disclaimer rules once; check_transcript() is pure inference.
    Thread-safe after construction.
    """

    def __init__(self, rules_dir: Path) -> None:
        _, disclaimer_sets = load_all_rules(rules_dir)
        self._rule_sets: list[DisclaimerRuleSet] = disclaimer_sets

        self._compiled: dict[str, list[re.Pattern[str]]] = {}
        self._applies_when: dict[str, list[re.Pattern[str]] | None] = {}
        self._rule_meta: dict[str, DisclaimerRuleDefinition] = {}
        self._denied_by: dict[str, list[re.Pattern[str]]] = {}
        self._denied_after: dict[str, list[re.Pattern[str]]] = {}
        self._denial_exceptions: dict[str, list[re.Pattern[str]]] = {}

        for ds in disclaimer_sets:
            if not ds.enabled:
                continue
            for rule in ds.rules:
                if not rule.enabled:
                    continue
                patterns: list[re.Pattern[str]] = []
                for phrase in rule.required_phrases:
                    if phrase.match_type == "exact":
                        patterns.append(re.compile(re.escape(phrase.text), re.IGNORECASE))
                    elif phrase.match_type == "regex":
                        patterns.append(re.compile(phrase.text, re.IGNORECASE))
                self._compiled[rule.rule_id] = patterns
                # Anchored so the denial must run right up to the warning
                self._denied_by[rule.rule_id] = [
                    re.compile(rf"(?:{p})\s*$", re.IGNORECASE) for p in rule.denied_by
                ]
                self._denied_after[rule.rule_id] = [
                    re.compile(p, re.IGNORECASE) for p in rule.denied_after
                ]
                self._denial_exceptions[rule.rule_id] = [
                    re.compile(p, re.IGNORECASE) for p in rule.denial_exceptions
                ]
                self._applies_when[rule.rule_id] = (
                    None
                    if rule.applies_when is None
                    else [re.compile(p, re.IGNORECASE) for p in rule.applies_when]
                )
                self._rule_meta[rule.rule_id] = rule

    def check_transcript(
        self,
        utterances: list[dict[str, Any]],
        call_id: str,
        call_end_time: datetime | None = None,
        phrase_events: Sequence[RiskEvent] = (),
    ) -> list[RiskEvent]:
        """
        Returns one RiskEvent per applicable disclaimer rule whose required
        phrases the agent never said. Pass the phrase matcher's events so that a
        call with a violation is always held to every disclaimer.
        """
        ts = call_end_time or datetime.now(timezone.utc)
        lines = [
            (str(u.get("speaker", "UNKNOWN")), str(u.get("text", u.get("utterance", ""))))
            for u in utterances
        ]
        full_text = " ".join(text for _, text in lines)
        # A customer reading out the warning does not mean the agent gave it
        agent_text = " ".join(text for speaker, text in lines if speaker != "CUSTOMER")
        always_apply = bool(phrase_events) or not full_text.strip()

        events: list[RiskEvent] = []
        for rule_id in self._compiled:
            rule = self._rule_meta[rule_id]
            if not rule.enabled:
                continue
            conditions = self._applies_when[rule_id]
            if (
                not always_apply
                and conditions is not None
                and not any(p.search(full_text) for p in conditions)
            ):
                continue
            if not self.check_single(rule_id, agent_text):
                events.append(RiskEvent(
                    event_id=str(uuid.uuid4()),
                    call_id=call_id,
                    rule_id=rule_id,
                    category="MISSING_DISCLAIMER",
                    utterance="",
                    matched_phrase="",
                    speaker="AGENT",
                    confidence=1.0,
                    triggered_at=ts,
                ))
        return events

    def check_single(self, rule_id: str, full_call_text: str) -> bool:
        """True if the disclaimer for rule_id IS satisfied (said, and not denied)."""
        return any(
            not self._is_denied(rule_id, full_call_text, hit.start(), hit.end())
            for pattern in self._compiled.get(rule_id, [])
            for hit in pattern.finditer(full_call_text)
        )

    def _is_denied(self, rule_id: str, text: str, start: int, end: int) -> bool:
        context = sentence_context(text, start, end)
        denied = any(p.search(context.before) for p in self._denied_by[rule_id]) or any(
            p.search(context.after) for p in self._denied_after[rule_id]
        )
        return denied and not any(
            p.search(context.after) for p in self._denial_exceptions[rule_id]
        )
