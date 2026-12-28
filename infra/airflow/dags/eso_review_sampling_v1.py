"""
ESO Review Sampling DAG — eso_review_sampling_v1

Picks the calls that compliance officers review, to measure what ESO misses (ADR-006).
Calls are sampled 4 days after they took place, once their scores are final.

Schedule: daily at 02:30 UTC. Pausing it stops new assignments; existing reviews remain.
After a pause it also samples the days in between.
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from airflow.decorators import dag, task

import services.shared

# Located through the package: the DAG folder depth differs between container and repository
_NLP_ENGINE = Path(services.shared.__file__).resolve().parents[1] / "nlp-engine"
if str(_NLP_ENGINE) not in sys.path:
    sys.path.insert(0, str(_NLP_ENGINE))


def _on_failure_callback(context: dict[str, Any]) -> None:
    """Publishes a structured failure alert to eso.alerts.ops."""
    from services.shared.kafka_ops import OpsAlerter

    alerter = OpsAlerter(brokers=os.environ.get("KAFKA_BROKERS", "kafka:29092").split(","))
    try:
        alerter.publish_failure(
            dag_id=context["dag"].dag_id,
            run_id=context["run_id"],
            task_id=context["task_instance"].task_id,
            error=str(context.get("exception", "Unknown error")),
        )
    finally:
        alerter.close()


@dag(
    dag_id="eso_review_sampling_v1",
    description="Picks calls for compliance review, to estimate what ESO misses.",
    schedule="30 2 * * *",
    start_date=datetime(2026, 5, 15),
    catchup=False,
    max_active_runs=1,
    default_args={
        "owner": "eso-platform",
        "execution_timeout": timedelta(minutes=30),
        "retries": 2,
        "on_failure_callback": _on_failure_callback,
    },
    tags=["eso", "compliance", "reviews"],
    doc_md=__doc__,
)
def eso_review_sampling_v1() -> None:

    @task()
    def sample() -> None:
        import psycopg2

        from rule_loader import load_all_rules
        from services.shared.logger import StructuredLogger
        from services.shared.review_sampling import (
            Rule,
            SamplingConfig,
            publish_rule_catalog,
            sample_pending_days,
        )

        detection_sets, disclaimer_sets = load_all_rules(_NLP_ENGINE / "rules")
        rules = [
            Rule(rule.rule_id, str(rule_set.category), rule.description.strip())
            for rule_set in [*detection_sets, *disclaimer_sets]
            for rule in rule_set.rules
            if rule.enabled
        ]

        conn = psycopg2.connect(os.environ.get("DATABASE_URL", ""))
        try:
            with conn:  # commits everything or nothing
                publish_rule_catalog(conn, rules)
                created = sample_pending_days(
                    conn, datetime.now(timezone.utc).date(), SamplingConfig()
                )
        finally:
            conn.close()

        StructuredLogger("eso-review-sampling-v1").info(
            "Review sampling complete",
            assignments={day.isoformat(): count for day, count in created.items()},
        )

    sample()


eso_review_sampling_v1()
