# Airflow plus an isolated dbt virtualenv for eso_analytics_v1.
# The STT/ML dependencies in requirements.txt are not installed here.
FROM apache/airflow:2.9.1-python3.11

# Needed by OpsAlerter, which reports DAG failures to eso.alerts.ops
RUN pip install --no-cache-dir kafka-python==2.0.2

COPY analytics/requirements.txt /tmp/dbt-requirements.txt
RUN python -m venv /home/airflow/dbt-venv \
  && /home/airflow/dbt-venv/bin/pip install --no-cache-dir -r /tmp/dbt-requirements.txt
