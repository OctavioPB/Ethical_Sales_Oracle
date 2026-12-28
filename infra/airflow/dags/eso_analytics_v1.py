"""
ESO Analytics DAG — eso_analytics_v1

Rebuilds and tests the dbt reporting models in analytics/ (schema `analytics`).
Batch reporting only: the live scoring path does not depend on it.

Schedule: daily at 03:00 UTC, after eso_data_retention_v1 (02:00).
"""

from __future__ import annotations

import os
from datetime import datetime, timedelta
from typing import Any

from airflow import DAG
from airflow.operators.bash import BashOperator

_DBT_BIN = os.getenv("DBT_BIN", "/home/airflow/dbt-venv/bin/dbt")
_DBT_PROJECT_DIR = os.getenv("DBT_PROJECT_DIR", "/opt/airflow/analytics")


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


with DAG(
    dag_id="eso_analytics_v1",
    description="Builds and tests the dbt reporting models.",
    schedule="0 3 * * *",
    start_date=datetime(2026, 5, 15),
    catchup=False,
    max_active_runs=1,
    default_args={
        "owner": "eso-platform",
        "retries": 2,
        "retry_delay": timedelta(minutes=5),
        "execution_timeout": timedelta(minutes=30),
        "on_failure_callback": _on_failure_callback,
    },
    tags=["eso", "analytics", "dbt"],
    doc_md=__doc__,
) as dag:
    BashOperator(
        task_id="dbt_build",
        bash_command=f"{_DBT_BIN} build --log-format json",
        # The project is mounted read-only, so dbt writes its artifacts elsewhere.
        env={
            "DBT_PROJECT_DIR": _DBT_PROJECT_DIR,
            "DBT_PROFILES_DIR": _DBT_PROJECT_DIR,
            "DBT_TARGET_PATH": "/tmp/dbt/target",
            "DBT_LOG_PATH": "/tmp/dbt/logs",
        },
        append_env=True,
    )
