"""Retention SQL, kept outside the DAG so it can be tested against a real database."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Sequence

REDACTED = "[REDACTED — retention period expired]"

# Calls stored before the pipeline recorded an end time fall back to their start time.
# Without this they would never expire.
_CALL_END = "COALESCE(c.ended_at, c.started_at)"

# Every column that holds transcript text or text derived from it
_TRANSCRIPT_COLUMNS: dict[str, tuple[str, ...]] = {
    "utterances": ("utterance",),
    "risk_events": ("utterance", "matched_phrase"),
    "llm_prompt_audits": ("rationale_text",),
    "review_findings": ("note",),
}


def find_calls_with_expired_audio(conn: Any, cutoff: datetime, limit: int = 1000) -> list[str]:
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT c.call_id::text
            FROM calls c
            WHERE {_CALL_END} < %s AND c.audio_purged_at IS NULL
            ORDER BY {_CALL_END}
            LIMIT %s
            """,
            (cutoff, limit),
        )
        return [row[0] for row in cur.fetchall()]


def mark_audio_purged(conn: Any, call_ids: Sequence[str]) -> int:
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE calls SET audio_purged_at = NOW() WHERE call_id = ANY(%s::uuid[])",
            (list(call_ids),),
        )
        return int(cur.rowcount)


def anonymise_transcripts(conn: Any, cutoff: datetime) -> dict[str, int]:
    """
    Overwrites transcript text of calls that ended before cutoff, in every table
    that holds it. Empty values stay empty. Returns the rows changed per table.
    The caller commits, so either every table is cleared or none is.
    """
    counts: dict[str, int] = {}
    with conn.cursor() as cur:
        for table, columns in _TRANSCRIPT_COLUMNS.items():
            assignments = ", ".join(
                f"{col} = CASE WHEN t.{col} = '' THEN '' ELSE %(redacted)s END" for col in columns
            )
            pending = " OR ".join(f"t.{col} NOT IN ('', %(redacted)s)" for col in columns)
            cur.execute(
                f"""
                UPDATE {table} t SET {assignments}
                FROM calls c
                WHERE t.call_id = c.call_id AND {_CALL_END} < %(cutoff)s AND ({pending})
                """,
                {"redacted": REDACTED, "cutoff": cutoff},
            )
            counts[table] = int(cur.rowcount)
    return counts
