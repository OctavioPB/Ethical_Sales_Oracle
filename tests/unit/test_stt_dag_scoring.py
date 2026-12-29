"""
Runs the scoring tasks of eso_stt_v1 with Airflow replaced by a stub, since Airflow
is not a development dependency.
"""

from __future__ import annotations

import importlib.util
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any, Callable
from unittest.mock import MagicMock

import pytest

from errors import LLMScorerError
from risk_types import LLMScoreResult, RiskEvent

_DAGS = Path(__file__).parents[2] / "infra" / "airflow" / "dags"
_CONTEXT = {"dag_run": SimpleNamespace(conf={"call_id": "call-1"}, run_id="run-1")}
_EVENT = {
    "eventId": "e1", "callId": "call-1", "ruleId": "PP-001", "category": "PROHIBITED_PROMISE",
    "utterance": "It has zero risk", "matchedPhrase": "zero risk",
    "triggeredAt": "2026-05-15T10:00:00+00:00",
}


@pytest.fixture
def load_dag(monkeypatch: pytest.MonkeyPatch) -> Callable[[str], tuple[Any, dict[str, Any]]]:
    tasks: dict[str, Any] = {}

    def task(*_: Any, **__: Any) -> Any:
        def register(fn: Any) -> Any:
            tasks[fn.__name__] = fn
            return MagicMock()  # wiring the DAG must not run the task
        return register

    decorators = ModuleType("airflow.decorators")
    decorators.dag = lambda **_: lambda fn: fn  # type: ignore[attr-defined]
    decorators.task = task  # type: ignore[attr-defined]
    models = ModuleType("airflow.models")
    models.DagRun = object  # type: ignore[attr-defined]
    dates = ModuleType("airflow.utils.dates")
    dates.days_ago = lambda _: None  # type: ignore[attr-defined]
    for name, module in {
        "airflow": ModuleType("airflow"), "airflow.decorators": decorators,
        "airflow.models": models, "airflow.utils": ModuleType("airflow.utils"),
        "airflow.utils.dates": dates,
    }.items():
        monkeypatch.setitem(sys.modules, name, module)

    def load(dag_id: str) -> tuple[Any, dict[str, Any]]:
        spec = importlib.util.spec_from_file_location(f"{dag_id}_under_test", _DAGS / f"{dag_id}.py")
        assert spec and spec.loader
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module, tasks

    return load


def test_dags_load(load_dag: Any) -> None:
    for dag_id in ("eso_stt_v1", "eso_llm_rescore_v1", "eso_data_retention_v1",
                   "eso_review_sampling_v1"):
        load_dag(dag_id)


@pytest.mark.parametrize("alert_fails", [False, True])
def test_llm_failure_publishes_rule_only_score(
    load_dag: Any, monkeypatch: pytest.MonkeyPatch, alert_fails: bool
) -> None:
    module, tasks = load_dag("eso_stt_v1")
    scorer, alerter, publisher = MagicMock(), MagicMock(), MagicMock()
    scorer.return_value.score.side_effect = LLMScorerError("quoted response: zero risk")
    if alert_fails:
        alerter.side_effect = RuntimeError("Kafka down")
    monkeypatch.setattr(module, "LLMScorer", scorer)
    monkeypatch.setattr(module, "OpsAlerter", alerter)
    monkeypatch.setattr(module, "CallScorePublisher", publisher)

    result = tasks["score_call"]([_EVENT], [], **_CONTEXT)
    result = json.loads(json.dumps(result))  # as passed between Airflow tasks
    tasks["publish_call_score"](result, **_CONTEXT)

    score, llm_result = publisher.return_value.publish.call_args.args
    assert (score.score, score.deterministic_score, score.llm_score) == (61, 61, None)
    assert score.detector_version.startswith("rules-")
    assert llm_result is None
    if not alert_fails:
        error = alerter.return_value.publish_failure.call_args.kwargs["error"]
        assert "rule-only" in error and "zero risk" not in error


def test_llm_success_keeps_llm_score_and_audit(load_dag: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    module, tasks = load_dag("eso_stt_v1")
    llm = LLMScoreResult(
        score=70, rationale="r", model="m", prompt_hash="p", response_hash="h",
        latency_ms=5, prompt_version="v1",
    )
    scorer, audit, publisher = MagicMock(), MagicMock(), MagicMock()
    scorer.return_value.score.return_value = llm
    monkeypatch.setattr(module, "LLMScorer", scorer)
    monkeypatch.setattr(module, "PromptAuditLogger", audit)
    monkeypatch.setattr(module, "CallScorePublisher", publisher)

    tasks["publish_call_score"](tasks["score_call"]([_EVENT], [], **_CONTEXT), **_CONTEXT)

    score, llm_result = publisher.return_value.publish.call_args.args
    assert (score.score, score.llm_score) == (70, 70)
    assert (llm_result.prompt_hash, llm_result.latency_ms) == ("p", 5)
    audit.return_value.log.assert_called_once()


def test_redaction_task_links_a_birth_date_to_the_question(
    load_dag: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SPACY_MODEL", "en_core_web_sm")
    monkeypatch.setenv("SPACY_MODEL_ES", "es_core_news_sm")
    _, tasks = load_dag("eso_stt_v1")
    utterances = [
        {"callId": "call-1", "speaker": "AGENT", "text": "What is your date of birth?"},
        {"callId": "call-1", "speaker": "CUSTOMER", "text": "15th June 1978."},
    ]
    result = tasks["redact_pii"](utterances)
    assert [(u["speaker"], u["text"], u["pii_redacted"]) for u in result] == [
        ("AGENT", "What is your date of birth?", False),
        ("CUSTOMER", "[DOB].", True),
    ]


def test_rescore_job_uses_the_critical_rules(load_dag: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    import call_score_publisher
    import llm_rescorer
    import psycopg2

    rescore_calls = MagicMock(return_value=SimpleNamespace(rescored=0, failed=0))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setattr(psycopg2, "connect", MagicMock())
    monkeypatch.setattr(call_score_publisher, "CallScorePublisher", MagicMock())
    monkeypatch.setattr(llm_rescorer, "rescore_calls", rescore_calls)
    _, tasks = load_dag("eso_llm_rescore_v1")
    tasks["rescore"]()

    aggregator = rescore_calls.call_args.kwargs["aggregator"]
    event = RiskEvent(
        event_id="e1", call_id="call-1", rule_id="PP-001", category="PROHIBITED_PROMISE",
        utterance="", matched_phrase="", speaker="AGENT", confidence=1.0,
        triggered_at=datetime.now(timezone.utc),
    )
    assert aggregator.aggregate([event], None, call_id="call-1").score == 61
