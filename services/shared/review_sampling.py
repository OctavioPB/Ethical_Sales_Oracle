"""
Chooses which calls compliance officers review (ADR-006).

Random queue: every unflagged call has the same chance of being picked. That makes the
sample of a whole month a fair one, even if some days have far more calls than others;
a fixed number per day would over-represent quiet days.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Iterable

# ESO raises no alert up to this score
UNFLAGGED_MAX_SCORE = 30
# First score of the medium, high and critical levels
_THRESHOLDS = [31, 61, 86]
_UNCERTAIN_DISTANCE = 3

# eso_llm_rescore_v1 can still change a score for 3 days
SETTLING_DAYS = 4


@dataclass(frozen=True)
class SamplingConfig:
    random_rate: float = 0.05
    highest_risk_per_day: int = 5
    uncertain_per_day: int = 5
    second_review_rate: float = 0.10


@dataclass(frozen=True)
class Rule:
    rule_id: str
    category: str
    description: str


def publish_rule_catalog(conn: Any, rules: Iterable[Rule]) -> None:
    """Copies the current rules to the database. Rules no longer in use become inactive."""
    with conn.cursor() as cur:
        cur.execute("UPDATE rule_catalog SET is_active = FALSE")
        for rule in rules:
            cur.execute(
                """
                INSERT INTO rule_catalog (rule_id, category, description, is_active)
                VALUES (%s, %s, %s, TRUE)
                ON CONFLICT (rule_id) DO UPDATE
                SET category = EXCLUDED.category, description = EXCLUDED.description,
                    is_active = TRUE
                """,
                (rule.rule_id, rule.category, rule.description),
            )


def sample_pending_days(conn: Any, today: date, config: SamplingConfig) -> dict[date, int]:
    """
    Samples every day since the last sampled one whose scores are final, so a missed run
    leaves no gap. The first run ever takes one day. Returns the assignments per day.
    The caller commits.
    """
    newest = today - timedelta(days=SETTLING_DAYS)
    with conn.cursor() as cur:
        cur.execute("SELECT MAX(call_date) FROM review_rounds")
        last = cur.fetchone()[0]
    day = last + timedelta(days=1) if last else newest
    created: dict[date, int] = {}
    while day <= newest:
        created[day] = sample_day(conn, day, config)
        day += timedelta(days=1)
    return created


def sample_day(conn: Any, day: date, config: SamplingConfig) -> int:
    """Samples the calls that started on a UTC day. Does nothing if it was sampled before."""
    with conn.cursor() as cur:
        cur.execute("DROP TABLE IF EXISTS pg_temp.review_population")
        cur.execute(
            """
            CREATE TEMP TABLE review_population AS
            SELECT c.call_id, s.score, s.detector_version,
                   s.score IS NOT NULL
                     AND EXISTS (SELECT 1 FROM utterances u WHERE u.call_id = c.call_id)
                     AS is_reviewable
            FROM calls c
            LEFT JOIN LATERAL (
                SELECT score, detector_version FROM call_risk_scores
                WHERE call_id = c.call_id ORDER BY scored_at DESC LIMIT 1
            ) s ON TRUE
            WHERE c.started_at >= %(day)s::timestamp AT TIME ZONE 'UTC'
              AND c.started_at < (%(day)s::timestamp + INTERVAL '1 day') AT TIME ZONE 'UTC'
            """,
            {"day": day},
        )
        cur.execute(
            """
            INSERT INTO review_rounds (call_date, random_rate, unflagged_call_count,
                                       flagged_call_count, unreviewable_call_count)
            SELECT %(day)s, %(rate)s,
                   COUNT(*) FILTER (WHERE is_reviewable AND score <= %(unflagged)s),
                   COUNT(*) FILTER (WHERE is_reviewable AND score > %(unflagged)s),
                   COUNT(*) FILTER (WHERE NOT is_reviewable)
            FROM review_population
            ON CONFLICT (call_date) DO NOTHING
            """,
            {"day": day, "rate": config.random_rate, "unflagged": UNFLAGGED_MAX_SCORE},
        )
        if cur.rowcount == 0:
            return 0

        # The random queue goes first: the others must not reduce anyone's chance in it
        cur.execute(
            """
            INSERT INTO review_assignments
                (call_id, call_date, queue, sampling_probability, score, detector_version)
            SELECT call_id, %(day)s, 'RANDOM', %(rate)s, score, detector_version
            FROM review_population
            WHERE is_reviewable AND score <= %(unflagged)s AND random() < %(rate)s
            """,
            {"day": day, "rate": config.random_rate, "unflagged": UNFLAGGED_MAX_SCORE},
        )
        # Chosen by score, not by chance, so the probability is 1
        cur.execute(
            """
            INSERT INTO review_assignments
                (call_id, call_date, queue, sampling_probability, score, detector_version)
            SELECT call_id, %(day)s, 'HIGHEST_RISK', 1, score, detector_version
            FROM review_population
            WHERE is_reviewable AND score > %(unflagged)s
            ORDER BY score DESC, random()
            LIMIT %(limit)s
            """,
            {"day": day, "unflagged": UNFLAGGED_MAX_SCORE, "limit": config.highest_risk_per_day},
        )
        # Probability among the calls the other two queues left over
        cur.execute(
            """
            INSERT INTO review_assignments
                (call_id, call_date, queue, sampling_probability, score, detector_version)
            SELECT call_id, %(day)s, 'UNCERTAIN',
                   LEAST(1.0, %(limit)s::float8 / COUNT(*) OVER ()), score, detector_version
            FROM review_population p
            WHERE is_reviewable
              AND EXISTS (SELECT 1 FROM unnest(%(thresholds)s) t
                          WHERE p.score BETWEEN t - %(distance)s AND t + %(distance)s - 1)
              AND NOT EXISTS (SELECT 1 FROM review_assignments a WHERE a.call_id = p.call_id)
            ORDER BY random()
            LIMIT %(limit)s
            """,
            {
                "day": day,
                "limit": config.uncertain_per_day,
                "thresholds": _THRESHOLDS,
                "distance": _UNCERTAIN_DISTANCE,
            },
        )
        cur.execute(
            """
            INSERT INTO review_assignments
                (call_id, call_date, queue, slot, sampling_probability, score, detector_version)
            SELECT call_id, call_date, queue, 2, sampling_probability, score, detector_version
            FROM review_assignments
            WHERE call_date = %s AND slot = 1 AND random() < %s
            """,
            (day, config.second_review_rate),
        )
        cur.execute("SELECT COUNT(*) FROM review_assignments WHERE call_date = %s", (day,))
        return int(cur.fetchone()[0])
