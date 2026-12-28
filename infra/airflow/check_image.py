"""Run inside the Airflow image: fails unless every DAG loads and its libraries import."""

import importlib
import sys

import spacy
from airflow.models import DagBag

# Imported by the services only when a task runs, so loading the DAGs does not cover them
for name in ("whisper", "pyannote.audio", "soundfile", "torch", "anthropic"):
    importlib.import_module(name)
for model in ("en_core_web_lg", "es_core_news_lg"):
    spacy.load(model)

bag = DagBag("/opt/airflow/dags", include_examples=False)
print("DAGs:", ", ".join(sorted(bag.dag_ids)))
for path, error in bag.import_errors.items():
    print(f"{path}\n{error}", file=sys.stderr)
if bag.import_errors or not bag.dag_ids:
    sys.exit(1)

# A call marked before its deletion request is sent would keep its audio forever
mark = bag.dags["eso_data_retention_v1"].get_task("mark_audio_purge_requested")
if "emit_audio_purge_events" not in mark.upstream_task_ids:
    sys.exit("mark_audio_purge_requested must run after emit_audio_purge_events")
