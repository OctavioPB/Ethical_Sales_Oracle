# ADR-003 — dbt for the Reporting Layer

**Status:** Accepted  
**Date:** 2026-12-28

## Context

Compliance needs historical metrics, such as which rules supervisors dispute most and how risk moves by desk. The operational tables hold the data, but the only aggregate today is a raw flag count in `GET /api/feedback/summary`. That count penalises rules that simply fire often.

## Decision

A dbt project in `analytics/` builds reporting tables in a separate `analytics` schema of the existing PostgreSQL database. The `eso_analytics_v1` Airflow DAG runs `dbt build` daily at 03:00 UTC.

| Model                 | Grain                  | Answers                                               |
| --------------------- | ---------------------- | ----------------------------------------------------- |
| `fct_rule_precision`  | rule, month            | How often a rule is disputed relative to how it fires |
| `fct_desk_risk_daily` | UTC date, region, desk | Call volume and risk level mix                        |

- **Batch only.** Live scoring, alerts and the dashboard do not depend on dbt.
- **No transcript text.** dbt connects as `eso_analytics`, which has column-level grants that exclude transcript text, supervisor free text and staff IDs. The retention DAG anonymises only source tables, so copies would outlive their retention period. A dbt test fails if access is ever granted.
- **Isolated install.** dbt has its own virtualenv because its dependencies conflict with Airflow's.
- **Full rebuild each run.** Late flags and re-scored calls are picked up without incremental logic. Revisit if the build becomes slow.

## Consequences

- `estimated_precision` depends on supervisors naming the rule they dispute. Flags without a rule are counted in `unattributed_flagged_call_count`, and `estimated_precision_conservative` counts them against every rule that fired on the call.
- dbt does not manage the application tables; those stay in `infra/docker/postgres/init/`.
- Production needs the `eso_analytics` role created with its own secret. The password in the init script is for development only.

## Alternatives considered

- **Plain SQL views:** enough for one or two metrics, but without tests, lineage or documentation.
- **TimescaleDB continuous aggregates:** suited to single-hypertable rollups; these metrics join several regular tables.
