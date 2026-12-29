"""
ESO LLM Re-score DAG — eso_llm_rescore_v1

Finds calls published with a rule-only score because the LLM was unavailable, and
scores them again. Calls older than 3 days keep their rule-only score and stay marked.

Schedule: every 15 minutes.
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from airflow.decorators import dag, task

import services.shared

# Located through the package: the DAG folder depth differs between container and repository
_SERVICES = Path(services.shared.__file__).resolve().parents[1]
for _p in (_SERVICES / "nlp-engine", _SERVICES / "risk-scorer"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))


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
    dag_id="eso_llm_rescore_v1",
    description="Adds the LLM score to calls that were published with rules only.",
    schedule="*/15 * * * *",
    start_date=datetime(2026, 5, 15),
    catchup=False,
    max_active_runs=1,
    default_args={
        "owner": "eso-platform",
        "execution_timeout": timedelta(minutes=30),
        "on_failure_callback": _on_failure_callback,
    },
    tags=["eso", "nlp", "llm"],
    doc_md=__doc__,
)
def eso_llm_rescore_v1() -> None:

    @task()
    def rescore() -> None:
        import psycopg2

        from call_score_publisher import CallScorePublisher
        from detector_version import detector_version
        from llm_rescorer import rescore_calls
        from llm_scorer import DEFAULT_MODEL, LLMScorer
        from prompt_audit_logger import PromptAuditLogger
        from rule_loader import load_critical_rule_ids
        from score_aggregator import ScoreAggregator
        from services.shared.logger import StructuredLogger

        db_url = os.environ.get("DATABASE_URL", "")
        model = os.environ.get("LLM_MODEL") or DEFAULT_MODEL
        prompt_version = os.environ.get("LLM_PROMPT_VERSION") or "v1"
        spacy_model = os.environ.get("SPACY_MODEL", "en_core_web_lg")
        spanish_model = os.environ.get("SPACY_MODEL_ES", "es_core_news_lg")

        publisher = CallScorePublisher(
            brokers=os.environ.get("KAFKA_BROKERS", "kafka:29092").split(","),
            database_url=db_url,
        )
        conn = psycopg2.connect(db_url)
        try:
            # Each LLM call takes seconds; do not hold a transaction open across them
            conn.autocommit = True
            result = rescore_calls(
                conn=conn,
                scorer=LLMScorer(
                    api_key=os.environ.get("ANTHROPIC_API_KEY", ""),
                    model=model,
                    prompt_version=prompt_version,
                ),
                audit_logger=PromptAuditLogger(database_url=db_url),
                aggregator=ScoreAggregator(
                    critical_rule_ids=load_critical_rule_ids(_SERVICES / "nlp-engine" / "rules")
                ),
                publisher=publisher,
                version=detector_version(
                    _SERVICES / "nlp-engine", prompt_version, model, spacy_model, spanish_model
                ),
            )
        finally:
            conn.close()
            publisher.close()

        StructuredLogger("eso-llm-rescore-v1").info(
            "LLM re-score complete", rescored=result.rescored, failed=result.failed
        )

    rescore()


eso_llm_rescore_v1()
