# Airflow with everything the DAGs need: the call pipeline (eso_stt_v1, eso_llm_rescore_v1),
# retention, and an isolated dbt virtualenv for eso_analytics_v1.
FROM apache/airflow:2.9.1-python3.11

# Listing apache-airflow again stops pip from replacing the Airflow version of the image.
# setuptools: openai-whisper is built from source and needs pkg_resources, which
# setuptools 81 removed.
COPY infra/airflow/requirements.txt /tmp/requirements.txt
RUN echo "setuptools<81" > /tmp/build-constraints.txt \
  && PIP_CONSTRAINT=/tmp/build-constraints.txt pip install --no-cache-dir \
    "apache-airflow==${AIRFLOW_VERSION}" -r /tmp/requirements.txt \
    --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-${AIRFLOW_VERSION}/constraints-3.11.txt" \
  && pip check

COPY analytics/requirements.txt /tmp/dbt-requirements.txt
RUN python -m venv /home/airflow/dbt-venv \
  && /home/airflow/dbt-venv/bin/pip install --no-cache-dir -r /tmp/dbt-requirements.txt

# Whisper and pyannote download their models here on first use. Created in the image so
# that a volume mounted on it belongs to the airflow user.
RUN mkdir -p /home/airflow/.cache
