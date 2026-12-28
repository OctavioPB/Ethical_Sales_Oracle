-- Role and schema for the dbt project in analytics/.
-- Idempotent. Init scripts only run on an empty volume, so apply it to an existing database with:
--   docker compose exec postgres psql -U eso -d eso -f /docker-entrypoint-initdb.d/03_analytics_role.sql

DO $ROLE$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eso_analytics') THEN
    CREATE ROLE eso_analytics LOGIN PASSWORD 'eso_analytics_dev_secret';  -- dev only
  END IF;
END $ROLE$;

CREATE SCHEMA IF NOT EXISTS analytics AUTHORIZATION eso_analytics;

-- Column-level grants: transcript text, supervisor free text and staff IDs stay unreadable.
GRANT SELECT (call_id, region, desk_id, started_at) ON calls TO eso_analytics;
GRANT SELECT (id, call_id, rule_id, category) ON risk_events TO eso_analytics;
GRANT SELECT (id, call_id, rule_ids) ON false_positive_flags TO eso_analytics;
GRANT SELECT ON call_risk_scores TO eso_analytics;
