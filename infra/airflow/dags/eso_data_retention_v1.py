"""
ESO Data Retention DAG — eso_data_retention_v1

Implements the regulatory retention policy:
  - Audio metadata: 30-day purge (audio files live in blob storage; this DAG
    marks DB records and emits a purge event to the storage service).
  - Transcript text (utterances, risk event quotes, LLM rationale): retained for
    7 years, then anonymised.
  - Risk scores, audit hashes, interventions: retained for 7 years (regulatory minimum).

Schedule: daily at 02:00 UTC (off-peak).

Regulatory references:
  - FCA SYSC 10A.1 (voice recording retention: 5 years, extended to 7 by firm policy)
  - GDPR Article 5(1)(e) — storage limitation principle
  - MiFID II Article 76 — record-keeping obligations
"""

from __future__ import annotations

import os
import json
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Generator

from airflow.decorators import dag, task
from airflow.utils.dates import days_ago

import psycopg2

from services.shared.retention import (
    anonymise_transcripts,
    find_calls_with_expired_audio,
    mark_audio_purged,
)

_DB_URL = os.getenv("DATABASE_URL", "")
_KAFKA_BROKERS = os.getenv("KAFKA_BROKERS", "localhost:9092").split(",")

# Retention thresholds
_AUDIO_PURGE_DAYS  = int(os.getenv("AUDIO_RETENTION_DAYS", "30"))
_TRANSCRIPT_YEARS  = int(os.getenv("TRANSCRIPT_RETENTION_YEARS", "7"))

@contextmanager
def _connect() -> Generator[Any, None, None]:
    """Commits on success, rolls back on error, and always closes."""
    conn = psycopg2.connect(_DB_URL)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


_DEFAULT_ARGS = {
    "owner": "eso-platform",
    "retries": 2,
    "retry_delay": timedelta(minutes=5),
    "email_on_failure": True,
    "email": ["ops@eso.internal"],
}


@dag(
    dag_id="eso_data_retention_v1",
    schedule_interval="0 2 * * *",   # 02:00 UTC daily
    start_date=days_ago(1),
    catchup=False,
    tags=["eso", "retention", "compliance", "sprint-7"],
    default_args=_DEFAULT_ARGS,
    doc_md=__doc__,
)
def data_retention_dag() -> None:

    @task()
    def identify_audio_eligible_calls() -> list[str]:
        """
        Returns call_ids whose audio retention window has expired (ended_at > 30 days ago).
        These calls need their audio purged from blob storage.
        """
        cutoff = datetime.now(timezone.utc) - timedelta(days=_AUDIO_PURGE_DAYS)
        with _connect() as conn:
            return find_calls_with_expired_audio(conn, cutoff)

    @task()
    def emit_audio_purge_events(call_ids: list[str]) -> int:
        """
        Publishes a purge event per call to eso.retention.audio-purge.
        The blob storage service consumes this topic and deletes the audio files.
        Returns the number of events emitted.
        """
        if not call_ids:
            return 0

        from kafka import KafkaProducer

        producer = KafkaProducer(
            bootstrap_servers=_KAFKA_BROKERS,
            value_serializer=lambda v: json.dumps(v).encode("utf-8"),
            acks="all",
        )
        try:
            pending = [
                producer.send(
                    "eso.retention.audio-purge",
                    key=call_id.encode(),
                    value={
                        "callId": call_id,
                        "requestedAt": datetime.now(timezone.utc).isoformat(),
                        "reason": "30_day_audio_retention",
                    },
                )
                for call_id in call_ids
            ]
            producer.flush(timeout=30)
            for request in pending:
                request.get(timeout=30)  # raises if Kafka did not accept it
            return len(call_ids)
        finally:
            producer.close()

    @task()
    def mark_audio_purge_requested(call_ids: list[str]) -> None:
        """
        Stamps audio_purged_at on each call record so the DAG is idempotent
        and doesn't re-emit events for already-processed calls.
        """
        if not call_ids:
            return

        with _connect() as conn:
            mark_audio_purged(conn, call_ids)

    @task()
    def anonymise_expired_transcripts() -> dict[str, int]:
        """
        Overwrites transcript text for calls that ended > 7 years ago with
        '[REDACTED — retention period expired]', in every table that holds it.

        In practice this window won't trigger for years; the mechanism must be
        in place and tested from day one to satisfy regulatory audit requirements.

        Returns the number of rows anonymised per table.
        """
        cutoff = datetime.now(timezone.utc) - timedelta(days=_TRANSCRIPT_YEARS * 365)
        with _connect() as conn:
            return anonymise_transcripts(conn, cutoff)

    @task()
    def log_retention_run(audio_count: int, anonymised_rows: dict[str, int]) -> None:
        """Emits a structured audit log entry for the retention run."""
        entry = {
            "level": "info",
            "event": "retention_run_complete",
            "dag_id": "eso_data_retention_v1",
            "audio_purge_events_emitted": audio_count,
            "rows_anonymised": anonymised_rows,
            "ran_at": datetime.now(timezone.utc).isoformat(),
        }
        import sys
        sys.stdout.write(json.dumps(entry) + "\n")

    # ── Wiring ────────────────────────────────────────────────────────────────

    eligible_calls   = identify_audio_eligible_calls()
    purge_count      = emit_audio_purge_events(eligible_calls)
    # Only after the requests are sent: a call marked too early keeps its audio forever
    purge_count >> mark_audio_purge_requested(eligible_calls)
    anonymised_rows  = anonymise_expired_transcripts()
    log_retention_run(purge_count, anonymised_rows)


data_retention_dag()
