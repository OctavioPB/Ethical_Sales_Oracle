"""
Score aggregator.

Combines the deterministic phrase-match score with the LLM contextual score into
a single CallRiskScore. The final score is the maximum of the two components —
a conservative strategy that ensures neither detector can suppress the other.

Category weights (deterministic contribution per event):
  PROHIBITED_PROMISE  → 30 pts  (most severe: explicit false guarantees)
  PRESSURE_TACTIC     → 20 pts  (deliberate manipulation of customer decision)
  OFF_SCRIPT_CLAIM    → 20 pts  (unverifiable product claims)
  MISSING_DISCLAIMER  → 12 pts  (regulatory omission — serious but not intentional)
  (anything else)     → 10 pts  (fallback for future category additions)

Minimum for Critical rules: if any rule marked CRITICAL in the rule files fired, the
deterministic score is at least CRITICAL_RULE_MINIMUM_SCORE. Without it, a guaranteed
return scored 30 (Low) when the agent also gave every required warning.

Deterministic score is capped at 100. The LLM score (0–100) is then taken as an
alternative rather than additive signal — final = max(deterministic, llm_score).
Without an LLM score, the deterministic score is final and llm_score is None.
"""

from __future__ import annotations

from collections.abc import Collection
from datetime import datetime, timezone

from risk_types import CallRiskScore, LLMScoreResult, RiskEvent

_CATEGORY_WEIGHTS: dict[str, int] = {
    "PROHIBITED_PROMISE": 30,
    "PRESSURE_TACTIC": 20,
    "OFF_SCRIPT_CLAIM": 20,
    "MISSING_DISCLAIMER": 12,
}
_DEFAULT_WEIGHT = 10

# 61 is the start of the High band. Provisional: Compliance has not confirmed it.
# Kept in code, not in an environment variable, so that detector_version records a change.
CRITICAL_RULE_MINIMUM_SCORE = 61


class ScoreAggregator:
    """Stateless; safe to call from multiple threads or Airflow tasks."""

    def __init__(self, critical_rule_ids: Collection[str]) -> None:
        """critical_rule_ids: from rule_loader.load_critical_rule_ids()."""
        self._critical_rule_ids = frozenset(critical_rule_ids)

    def aggregate(
        self,
        risk_events: list[RiskEvent],
        llm_result: LLMScoreResult | None,
        call_id: str,
        scored_at: datetime | None = None,
        detector_version: str | None = None,
    ) -> CallRiskScore:
        """
        Returns a CallRiskScore whose `score` is max(deterministic, llm_result.score).
        Both component scores are preserved in the returned object for auditability.
        """
        deterministic = min(
            100,
            sum(_CATEGORY_WEIGHTS.get(e.category, _DEFAULT_WEIGHT) for e in risk_events),
        )
        if any(e.rule_id in self._critical_rule_ids for e in risk_events):
            deterministic = max(deterministic, CRITICAL_RULE_MINIMUM_SCORE)
        llm_score = llm_result.score if llm_result else None
        final = deterministic if llm_score is None else max(deterministic, llm_score)

        return CallRiskScore(
            call_id=call_id,
            score=final,
            deterministic_score=deterministic,
            llm_score=llm_score,
            event_count=len(risk_events),
            scored_at=scored_at or datetime.now(timezone.utc),
            detector_version=detector_version,
        )
