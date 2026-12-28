-- Lets a call be scored by the rules alone when the LLM is unavailable (llm_score NULL),
-- and records what produced each score.
-- Idempotent. Apply to an existing database with infra/docker/postgres/migrate.sh.

ALTER TABLE call_risk_scores ALTER COLUMN llm_score DROP NOT NULL;
ALTER TABLE call_risk_scores ALTER COLUMN prompt_hash DROP NOT NULL;
ALTER TABLE call_risk_scores ALTER COLUMN response_hash DROP NOT NULL;
ALTER TABLE call_risk_scores ALTER COLUMN latency_ms DROP NOT NULL;

-- NULL for scores written before this column existed
ALTER TABLE call_risk_scores ADD COLUMN IF NOT EXISTS detector_version TEXT;
