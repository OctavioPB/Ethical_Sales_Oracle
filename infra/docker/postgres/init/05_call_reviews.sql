-- Call reviews by compliance officers, used to measure what ESO misses (ADR-006).
-- Idempotent. Apply to an existing database with infra/docker/postgres/migrate.sh.

-- Names of the detection rules, copied from the rule files by eso_review_sampling_v1 so that
-- reviewers can pick one. Retired rules stay, because old reviews refer to them.
CREATE TABLE IF NOT EXISTS rule_catalog (
  rule_id     TEXT PRIMARY KEY,
  category    TEXT NOT NULL,
  description TEXT NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

-- One row per sampled day. Freezes the population the random sample was drawn from:
-- scores may change later, and the estimates need the counts as they were.
CREATE TABLE IF NOT EXISTS review_rounds (
  call_date               DATE PRIMARY KEY,  -- UTC day on which the calls started
  random_rate             NUMERIC(6,5) NOT NULL CHECK (random_rate > 0 AND random_rate <= 1),
  unflagged_call_count    INTEGER NOT NULL,
  flagged_call_count      INTEGER NOT NULL,
  unreviewable_call_count INTEGER NOT NULL,  -- no score or no transcript, so never sampled
  sampled_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_assignments (
  assignment_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id              UUID NOT NULL REFERENCES calls(call_id),
  call_date            DATE NOT NULL REFERENCES review_rounds(call_date),
  queue                TEXT NOT NULL CHECK (queue IN ('RANDOM', 'HIGHEST_RISK', 'UNCERTAIN')),
  -- 2 is an independent second review by another person, to measure agreement
  slot                 SMALLINT NOT NULL DEFAULT 1 CHECK (slot IN (1, 2)),
  sampling_probability DOUBLE PRECISION NOT NULL
    CHECK (sampling_probability > 0 AND sampling_probability <= 1),
  score                SMALLINT NOT NULL,    -- when sampled
  detector_version     TEXT,
  -- The reviewer working on it. The API lets a claim lapse if no review follows.
  claimed_by           TEXT,
  claimed_at           TIMESTAMPTZ,
  UNIQUE (call_id, slot)
);
CREATE INDEX IF NOT EXISTS idx_review_assignments_call_date ON review_assignments(call_date);

-- Append-only. A correction is a new row for the same assignment; the latest one counts.
CREATE TABLE IF NOT EXISTS call_reviews (
  review_id     BIGSERIAL PRIMARY KEY,
  assignment_id UUID NOT NULL REFERENCES review_assignments(assignment_id),
  verdict       TEXT NOT NULL CHECK (verdict IN ('VIOLATION', 'CLEAN', 'UNSURE')),
  -- Speech-to-text errors only show up when the reviewer heard the firm's own recording
  source        TEXT NOT NULL CHECK (source IN ('TRANSCRIPT', 'RECORDING')),
  reviewer_id   TEXT NOT NULL,
  reviewed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_call_reviews_assignment ON call_reviews(assignment_id);

CREATE TABLE IF NOT EXISTS review_findings (
  id           BIGSERIAL PRIMARY KEY,
  review_id    BIGINT NOT NULL REFERENCES call_reviews(review_id),
  call_id      UUID NOT NULL REFERENCES calls(call_id),  -- lets retention clear old notes
  rule_id      TEXT REFERENCES rule_catalog(rule_id),   -- NULL: no rule covers this
  utterance_id BIGINT REFERENCES utterances(id),        -- NULL: something was not said
  note         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_review_findings_review ON review_findings(review_id);

-- Exact (Clopper-Pearson) one-sided upper bound for a proportion: the highest rate at which
-- seeing `hits` or fewer in `n` still has probability 1 - confidence. NULL when n = 0.
CREATE OR REPLACE FUNCTION binomial_upper_bound(
  hits BIGINT, n BIGINT, confidence DOUBLE PRECISION DEFAULT 0.95
) RETURNS DOUBLE PRECISION LANGUAGE plpgsql IMMUTABLE AS $BOUND$
DECLARE
  low DOUBLE PRECISION := 0;
  high DOUBLE PRECISION := 1;
  p DOUBLE PRECISION;
  log_term DOUBLE PRECISION;
  cumulative DOUBLE PRECISION;
BEGIN
  IF n = 0 THEN RETURN NULL; END IF;
  IF hits >= n THEN RETURN 1; END IF;
  FOR step IN 1..50 LOOP
    p := (low + high) / 2;
    log_term := n * ln(1 - p);
    cumulative := 0;
    FOR i IN 0..hits LOOP
      IF i > 0 THEN
        log_term := log_term + ln((n - i + 1)::DOUBLE PRECISION / i) + ln(p) - ln(1 - p);
      END IF;
      -- exp() raises an error on underflow; smaller terms do not matter
      IF log_term > -700 THEN cumulative := cumulative + exp(log_term); END IF;
    END LOOP;
    IF cumulative > 1 - confidence THEN low := p; ELSE high := p; END IF;
  END LOOP;
  RETURN high;
END $BOUND$;

-- Reporting reads verdicts, never who reviewed or what they wrote. The role is created by
-- 03_analytics_role.sql; if you run that script later, run migrate.sh again.
DO $GRANTS$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eso_analytics') THEN
    GRANT SELECT ON review_rounds TO eso_analytics;
    GRANT SELECT (assignment_id, call_id, call_date, queue, slot, score)
      ON review_assignments TO eso_analytics;
    GRANT SELECT (review_id, assignment_id, verdict, source) ON call_reviews TO eso_analytics;
    GRANT SELECT (review_id, rule_id) ON review_findings TO eso_analytics;
  END IF;
END $GRANTS$;
