"""
Runs the retention and re-score SQL against a real PostgreSQL with the project schema.
Skipped unless ESO_TEST_DATABASE_URL is set. Every test rolls back its changes.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any, Generator

import pytest

from errors import LLMScorerError
from llm_rescorer import find_rule_only_calls, rescore_calls
from score_aggregator import ScoreAggregator
from services.shared.retention import (
    REDACTED,
    anonymise_transcripts,
    find_calls_with_expired_audio,
    mark_audio_purged,
)

_URL = os.environ.get("ESO_TEST_DATABASE_URL", "")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not _URL, reason="ESO_TEST_DATABASE_URL is not set"),
]

NOW = datetime.now(timezone.utc)
CUTOFF = NOW - timedelta(days=7 * 365)
OLD = CUTOFF - timedelta(days=1)


@pytest.fixture
def conn() -> Generator[Any, None, None]:
    import psycopg2

    connection = psycopg2.connect(_URL)
    try:
        yield connection
    finally:
        connection.rollback()
        connection.close()


def _run(conn: Any, sql: str, *args: Any) -> list[Any]:
    with conn.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchall() if cur.description else []


def _add_call(conn: Any, started: datetime, ended: datetime | None, phrase: str = "zero risk") -> str:
    call_id = str(uuid.uuid4())
    _run(
        conn,
        "INSERT INTO calls (call_id, region, desk_id, agent_id, started_at, ended_at)"
        " VALUES (%s, 'EU', 'desk_t', 'agent_t', %s, %s)",
        call_id, started, ended,
    )
    _run(
        conn,
        "INSERT INTO utterances (call_id, speaker, utterance, started_at, ended_at)"
        " VALUES (%s, 'AGENT', 'It has zero risk', %s, %s)",
        call_id, started, started,
    )
    _run(
        conn,
        "INSERT INTO risk_events (call_id, rule_id, category, utterance, matched_phrase,"
        " confidence, triggered_at)"
        " VALUES (%s, 'PP-001', 'PROHIBITED_PROMISE', 'It has zero risk', %s, 1, %s)",
        call_id, phrase, started,
    )
    _run(
        conn,
        "INSERT INTO llm_prompt_audits (call_id, prompt_hash, response_hash, prompt_version,"
        " model, score, latency_ms, rationale_text)"
        " VALUES (%s, 'p', 'r', 'v1', 'm', 50, 1, 'Said zero risk')",
        call_id,
    )
    return call_id


def _texts(conn: Any, call_id: str) -> tuple[Any, ...]:
    return _run(
        conn,
        "SELECT u.utterance, r.utterance, r.matched_phrase, a.rationale_text"
        " FROM utterances u JOIN risk_events r USING (call_id)"
        " JOIN llm_prompt_audits a USING (call_id) WHERE call_id = %s",
        call_id,
    )[0]


def _add_score(conn: Any, call_id: str, llm: int | None, scored: datetime, events: int = 1) -> None:
    _run(
        conn,
        "INSERT INTO call_risk_scores (call_id, score, deterministic_score, llm_score,"
        " event_count, scored_at) VALUES (%s, 30, 30, %s, %s, %s)",
        call_id, llm, events, scored,
    )


class TestRetention:
    @pytest.mark.parametrize("ended", [OLD, None])
    def test_clears_every_copy_of_expired_text(self, conn: Any, ended: datetime | None) -> None:
        call_id = _add_call(conn, OLD, ended)
        anonymise_transcripts(conn, CUTOFF)
        assert _texts(conn, call_id) == (REDACTED,) * 4

    def test_keeps_calls_inside_the_retention_period(self, conn: Any) -> None:
        # Started before the cutoff but ended after it
        call_id = _add_call(conn, OLD, CUTOFF + timedelta(minutes=1))
        anonymise_transcripts(conn, CUTOFF)
        assert _texts(conn, call_id)[0] == "It has zero risk"

    def test_second_run_changes_nothing_and_empty_stays_empty(self, conn: Any) -> None:
        call_id = _add_call(conn, OLD, OLD, phrase="")
        anonymise_transcripts(conn, CUTOFF)
        assert _texts(conn, call_id)[2] == ""
        assert set(anonymise_transcripts(conn, CUTOFF).values()) == {0}

    def test_clears_review_notes(self, conn: Any) -> None:
        call_id = _add_call(conn, OLD, OLD)
        _run(
            conn,
            """
            WITH round AS (
                INSERT INTO review_rounds VALUES (%s, 0.05, 1, 0, 0) RETURNING call_date
            ), assignment AS (
                INSERT INTO review_assignments (call_id, call_date, queue, sampling_probability, score)
                SELECT %s, call_date, 'RANDOM', 0.05, 30 FROM round RETURNING assignment_id
            ), review AS (
                INSERT INTO call_reviews (assignment_id, verdict, source, reviewer_id)
                SELECT assignment_id, 'UNSURE', 'TRANSCRIPT', 'r' FROM assignment RETURNING review_id
            )
            INSERT INTO review_findings (review_id, call_id, note)
            SELECT review_id, %s, 'Said zero risk' FROM review
            """,
            OLD.date(), call_id, call_id,
        )
        anonymise_transcripts(conn, CUTOFF)
        assert _run(conn, "SELECT note FROM review_findings WHERE call_id = %s", call_id) == [(REDACTED,)]

    def test_audio_is_listed_until_marked_purged(self, conn: Any) -> None:
        old, recent = _add_call(conn, OLD, None), _add_call(conn, NOW, NOW)
        found = find_calls_with_expired_audio(conn, CUTOFF)
        assert old in found and recent not in found
        assert mark_audio_purged(conn, [old]) == 1
        assert old not in find_calls_with_expired_audio(conn, CUTOFF)


class TestFindRuleOnlyCalls:
    def _found(self, conn: Any) -> list[str]:
        return find_rule_only_calls(conn, NOW - timedelta(days=3), 10_000)

    def test_uses_the_latest_score(self, conn: Any) -> None:
        pending, done = _add_call(conn, NOW, NOW), _add_call(conn, NOW, NOW)
        _add_score(conn, pending, None, NOW)
        _add_score(conn, done, None, NOW - timedelta(hours=1))
        _add_score(conn, done, 80, NOW)
        found = self._found(conn)
        assert pending in found and done not in found

    def test_skips_calls_whose_risk_events_are_not_all_stored(self, conn: Any) -> None:
        call_id = _add_call(conn, NOW, NOW)
        _add_score(conn, call_id, None, NOW, events=2)
        assert call_id not in self._found(conn)

    def test_skips_old_calls(self, conn: Any) -> None:
        call_id = _add_call(conn, NOW, NOW)
        _add_score(conn, call_id, None, NOW - timedelta(days=4))
        assert call_id not in self._found(conn)


class _Fakes:
    """Stands in for the LLM, audit log and publisher, and records the order of calls."""

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.attempts = 0
        self.steps: list[tuple[str, Any]] = []

    def score(self, utterances: Any, risk_events: Any, call_id: str) -> Any:
        self.attempts += 1
        if self.fail:
            raise LLMScorerError("down")
        assert utterances == [{"speaker": "AGENT", "text": "It has zero risk"}]
        return SimpleNamespace(score=90)

    def log(self, call_id: str, result: Any) -> None:
        self.steps.append(("audit", call_id))

    def publish(self, score: Any, llm_result: Any) -> None:
        self.steps.append(("publish", score))


def _rescore(conn: Any, fakes: _Fakes) -> Any:
    return rescore_calls(conn, fakes, fakes, ScoreAggregator({"PP-001"}), fakes, version="ver")


class TestRescore:
    def test_audits_then_publishes_the_combined_score(self, conn: Any) -> None:
        call_id = _add_call(conn, NOW, NOW)
        _add_score(conn, call_id, None, NOW)
        fakes = _Fakes()
        assert _rescore(conn, fakes).rescored == 1
        assert [step for step, _ in fakes.steps] == ["audit", "publish"]
        score = fakes.steps[1][1]
        assert (score.score, score.deterministic_score, score.llm_score) == (90, 61, 90)
        assert (score.event_count, score.detector_version) == (1, "ver")

    def test_stops_while_the_llm_is_down(self, conn: Any) -> None:
        for _ in range(5):
            _add_score(conn, _add_call(conn, NOW, NOW), None, NOW)
        fakes = _Fakes(fail=True)
        assert _rescore(conn, fakes).failed == 3
        assert fakes.attempts == 3 and fakes.steps == []
