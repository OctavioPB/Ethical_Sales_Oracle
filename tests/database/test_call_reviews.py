"""
Runs the review sampling SQL and the miss-rate bound against a real PostgreSQL.
Skipped unless ESO_TEST_DATABASE_URL is set. Every test rolls back its changes.
"""

from __future__ import annotations

import os
import random
from datetime import date, timedelta
from typing import Any, Generator

import pytest

from services.shared.review_sampling import (
    SETTLING_DAYS,
    Rule,
    SamplingConfig,
    publish_rule_catalog,
    sample_day,
    sample_pending_days,
)

_URL = os.environ.get("ESO_TEST_DATABASE_URL", "")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not _URL, reason="ESO_TEST_DATABASE_URL is not set"),
]

DAY = date(2031, 3, 10)  # no seed data on this day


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


def _add_calls(conn: Any, scores: list[int | None], started: str = "2031-03-10 12:00+00",
               transcript: bool = True) -> None:
    for score in scores:
        call_id = _run(
            conn,
            "INSERT INTO calls (call_id, region, desk_id, agent_id, started_at)"
            " VALUES (gen_random_uuid(), 'EU', 'desk_t', 'agent_t', %s) RETURNING call_id",
            started,
        )[0][0]
        if transcript:
            _run(
                conn,
                "INSERT INTO utterances (call_id, speaker, utterance, started_at, ended_at)"
                " VALUES (%s, 'AGENT', 'Hello', %s, %s)",
                call_id, started, started,
            )
        if score is not None:
            _run(
                conn,
                "INSERT INTO call_risk_scores (call_id, score, deterministic_score, event_count,"
                " scored_at, detector_version) VALUES (%s, %s, %s, 0, %s, 'v-test')",
                call_id, score, score, started,
            )


def _queue(conn: Any, queue: str) -> list[Any]:
    return _run(
        conn,
        "SELECT score, sampling_probability, slot FROM review_assignments"
        " WHERE call_date = %s AND queue = %s ORDER BY score, slot",
        DAY, queue,
    )


def test_every_unflagged_call_can_be_picked(conn: Any) -> None:
    _add_calls(conn, [0, 15, 30, 31, 90])
    sample_day(conn, DAY, SamplingConfig(random_rate=1, second_review_rate=0))

    assert _queue(conn, "RANDOM") == [(0, 1.0, 1), (15, 1.0, 1), (30, 1.0, 1)]


def test_random_queue_follows_its_rate_and_records_it(conn: Any) -> None:
    _add_calls(conn, [10] * 1000)
    sample_day(conn, DAY, SamplingConfig(random_rate=0.3, uncertain_per_day=0, second_review_rate=0))

    picked = _queue(conn, "RANDOM")
    assert 215 < len(picked) < 385  # 300, give or take almost six standard deviations
    assert {probability for _, probability, _ in picked} == {0.3}


def test_other_queues(conn: Any) -> None:
    _add_calls(conn, [5, 29, 32, 45, 60, 62, 87, 95])
    sample_day(
        conn, DAY,
        SamplingConfig(random_rate=0.00001, highest_risk_per_day=2, uncertain_per_day=2,
                       second_review_rate=0),
    )

    assert [row[0] for row in _queue(conn, "HIGHEST_RISK")] == [87, 95]
    uncertain = _queue(conn, "UNCERTAIN")
    assert len(uncertain) == 2
    assert {row[0] for row in uncertain} <= {29, 32, 60, 62}
    assert {row[1] for row in uncertain} == {0.5}  # 2 of the 4 candidates


def test_same_day_is_sampled_once(conn: Any) -> None:
    _add_calls(conn, [10] * 50 + [70] * 10)
    config = SamplingConfig(random_rate=0.5, second_review_rate=0.5)
    created = sample_day(conn, DAY, config)
    before = _run(conn, "SELECT * FROM review_assignments ORDER BY assignment_id")
    _add_calls(conn, [10] * 50)

    assert created > 0
    assert sample_day(conn, DAY, config) == 0
    assert _run(conn, "SELECT * FROM review_assignments ORDER BY assignment_id") == before


def test_round_counts_the_population_of_the_utc_day(conn: Any) -> None:
    _add_calls(conn, [10, 30, 31, None])
    _add_calls(conn, [10], transcript=False)
    _add_calls(conn, [10], started="2031-03-11 01:00+02")  # 23:00 UTC on the day
    _add_calls(conn, [10], started="2031-03-11 00:00+00")
    sample_day(conn, DAY, SamplingConfig())

    counts = _run(
        conn,
        "SELECT unflagged_call_count, flagged_call_count, unreviewable_call_count"
        " FROM review_rounds WHERE call_date = %s",
        DAY,
    )
    assert counts == [(3, 1, 2)]


def test_second_review_is_an_extra_assignment(conn: Any) -> None:
    _add_calls(conn, [10])
    sample_day(conn, DAY, SamplingConfig(random_rate=1, second_review_rate=1))

    assert _queue(conn, "RANDOM") == [(10, 1.0, 1), (10, 1.0, 2)]


def test_missed_runs_are_caught_up(conn: Any) -> None:
    _run(conn, "DELETE FROM review_findings")
    _run(conn, "DELETE FROM call_reviews")
    _run(conn, "DELETE FROM review_assignments")
    _run(conn, "DELETE FROM review_rounds")
    today = DAY + timedelta(days=SETTLING_DAYS)

    assert list(sample_pending_days(conn, today, SamplingConfig())) == [DAY]
    assert list(sample_pending_days(conn, today, SamplingConfig())) == []
    assert list(sample_pending_days(conn, today + timedelta(days=2), SamplingConfig())) == [
        DAY + timedelta(days=1), DAY + timedelta(days=2),
    ]


def test_rule_catalog_keeps_retired_rules(conn: Any) -> None:
    publish_rule_catalog(conn, [Rule("ZZ-001", "PRESSURE_TACTIC", "old")])
    publish_rule_catalog(conn, [Rule("ZZ-002", "PRESSURE_TACTIC", "new")])

    rows = _run(conn, "SELECT rule_id, is_active FROM rule_catalog WHERE rule_id LIKE 'ZZ%%' ORDER BY 1")
    assert rows == [("ZZ-001", False), ("ZZ-002", True)]


@pytest.mark.parametrize(
    ("hits", "n", "expected"),
    [
        (0, 300, 1 - 0.05 ** (1 / 300)),  # closed form when nothing is found: about 1%
        (0, 600, 1 - 0.05 ** (1 / 600)),  # about 0.5%
        (9, 10, 0.95 ** (1 / 10)),        # closed form when all but one are hits
        (1, 2, 0.95 ** (1 / 2)),
        (10, 10, 1.0),
        (0, 0, None),
    ],
)
def test_upper_bound_matches_closed_forms(conn: Any, hits: int, n: int, expected: float | None) -> None:
    bound = _run(conn, "SELECT binomial_upper_bound(%s, %s)", hits, n)[0][0]
    assert bound == (None if expected is None else pytest.approx(expected, abs=1e-9))


def test_upper_bound_handles_large_samples(conn: Any) -> None:
    # The normal approximation is accurate here: 0.5 + 1.645 * sqrt(0.25 / 20000)
    assert _run(conn, "SELECT binomial_upper_bound(10000, 20000)")[0][0] == pytest.approx(0.5058, abs=1e-4)


def test_bound_covers_the_true_rate_in_95_percent_of_months(conn: Any) -> None:
    rng = random.Random(6)
    true_rates, hits, sizes = [], [], []
    for _ in range(1000):
        # Days differ in volume and in violation rate, as they would in practice
        violations = [
            rng.random() < day_rate
            for day_rate in (rng.uniform(0, 0.04) for _ in range(30))
            for _ in range(rng.randint(20, 180))
        ]
        sample = [v for v in violations if rng.random() < 0.05]
        true_rates.append(sum(violations) / len(violations))
        hits.append(sum(sample))
        sizes.append(len(sample))

    bounds = _run(
        conn,
        "SELECT binomial_upper_bound(h, n) FROM unnest(%s::bigint[], %s::bigint[])"
        " WITH ORDINALITY AS s (h, n, i) ORDER BY i",
        hits, sizes,
    )
    covered = sum(rate <= bound for rate, (bound,) in zip(true_rates, bounds, strict=True))
    assert covered >= 930  # 950, less three standard errors of the simulation
