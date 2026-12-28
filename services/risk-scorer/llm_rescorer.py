"""
Adds the LLM score to calls that were published with rules only.

When the LLM is unavailable, the pipeline publishes a rule-only score (llm_score NULL)
instead of no score. This module scores those calls again once the LLM is back.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from errors import LLMScorerError
from risk_types import RiskEvent

# Stop when this many calls fail in a row: the LLM is probably still down.
# Not one, because a single call can fail for its own reasons.
_MAX_CONSECUTIVE_FAILURES = 3


@dataclass
class RescoreResult:
    rescored: int = 0
    failed: int = 0


def find_rule_only_calls(conn: Any, since: datetime, limit: int) -> list[str]:
    """
    Calls whose latest score has no LLM score.

    The pipeline stores transcripts and risk events in parallel with scoring. A call is
    only picked once its transcript and all its risk events are stored; scoring part of
    the evidence could lower the score.
    """
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT call_id::text
            FROM (
                SELECT DISTINCT ON (call_id) call_id, llm_score, event_count
                FROM call_risk_scores
                WHERE scored_at >= %s
                ORDER BY call_id, scored_at DESC
            ) latest
            WHERE llm_score IS NULL
              AND event_count = (
                  SELECT COUNT(*) FROM risk_events r WHERE r.call_id = latest.call_id
              )
              AND EXISTS (SELECT 1 FROM utterances u WHERE u.call_id = latest.call_id)
            ORDER BY random()  -- so calls that always fail cannot block the others
            LIMIT %s
            """,
            (since, limit),
        )
        return [row[0] for row in cur.fetchall()]


def load_call(conn: Any, call_id: str) -> tuple[list[dict[str, Any]], list[RiskEvent]]:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT speaker, utterance FROM utterances WHERE call_id = %s ORDER BY started_at, id",
            (call_id,),
        )
        utterances = [{"speaker": speaker, "text": text} for speaker, text in cur.fetchall()]
        cur.execute(
            """
            SELECT id, rule_id, category, utterance, matched_phrase, speaker,
                   confidence, triggered_at
            FROM risk_events WHERE call_id = %s ORDER BY id
            """,
            (call_id,),
        )
        events = [
            RiskEvent(
                event_id=str(r[0]),
                call_id=call_id,
                rule_id=r[1],
                category=r[2],
                utterance=r[3],
                matched_phrase=r[4],
                speaker=r[5],
                confidence=float(r[6]),
                triggered_at=r[7],
            )
            for r in cur.fetchall()
        ]
    return utterances, events


def rescore_calls(
    conn: Any,
    scorer: Any,
    audit_logger: Any,
    aggregator: Any,
    publisher: Any,
    version: str,
    max_age: timedelta = timedelta(days=3),
    limit: int = 50,
) -> RescoreResult:
    result = RescoreResult()
    consecutive_failures = 0
    since = datetime.now(timezone.utc) - max_age

    for call_id in find_rule_only_calls(conn, since, limit):
        utterances, events = load_call(conn, call_id)
        try:
            llm_result = scorer.score(utterances=utterances, risk_events=events, call_id=call_id)
        except LLMScorerError:
            result.failed += 1
            consecutive_failures += 1
            if consecutive_failures >= _MAX_CONSECUTIVE_FAILURES:
                break
            continue
        consecutive_failures = 0
        # Audit first: an LLM score must never be published without its audit record
        audit_logger.log(call_id=call_id, result=llm_result)
        score = aggregator.aggregate(
            risk_events=events, llm_result=llm_result, call_id=call_id, detector_version=version
        )
        publisher.publish(score, llm_result)
        result.rescored += 1
    return result
