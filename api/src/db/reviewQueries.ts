import type { Pool } from 'pg';

// A reviewer who does not finish within this time loses the call to the next one
const CLAIM_LIFETIME = '4 hours';

export interface ReviewTask {
  assignmentId: string;
  callId: string;
  startedAt: string;
  utterances: { id: number; speaker: 'AGENT' | 'CUSTOMER'; utterance: string; startedAt: string }[];
  rules: { ruleId: string; category: string; description: string }[];
}

export interface ReviewInput {
  verdict: 'VIOLATION' | 'CLEAN' | 'UNSURE';
  source: 'TRANSCRIPT' | 'RECORDING';
  findings: { ruleId: string | null; utteranceId: number | null; note: string }[];
}

export type SubmitResult =
  | { status: 'created'; reviewId: number }
  | { status: 'not_found' | 'not_claimed' | 'unknown_rule_or_line' };

/**
 * Claims the next call for a reviewer, or returns the one they already have open.
 *
 * Reviews are blind: the result must not hint at what ESO thought of the call. That includes
 * the queue, which says whether ESO flagged it, and whether this is a second review.
 */
export async function claimNextReview(pool: Pool, reviewerId: string): Promise<ReviewTask | null> {
  // Within a day the order follows the random assignment ID. That mixes the queues, so the
  // position of a call gives nothing away either.
  const claimed = await pool.query<{ assignment_id: string; call_id: string }>(
    `UPDATE review_assignments
     SET claimed_by = $1, claimed_at = NOW()
     WHERE assignment_id = (
       SELECT a.assignment_id
       FROM review_assignments a
       WHERE NOT EXISTS (SELECT 1 FROM call_reviews r WHERE r.assignment_id = a.assignment_id)
         AND (a.claimed_by IS NULL OR a.claimed_by = $1
              OR a.claimed_at < NOW() - $2::interval)
         -- The second review of a call must come from someone else
         AND NOT EXISTS (
           SELECT 1 FROM review_assignments other
           WHERE other.call_id = a.call_id AND other.slot <> a.slot
             AND (other.claimed_by = $1 OR EXISTS (
               SELECT 1 FROM call_reviews r
               WHERE r.assignment_id = other.assignment_id AND r.reviewer_id = $1)))
       ORDER BY (a.claimed_by IS NOT DISTINCT FROM $1) DESC, a.call_date, a.assignment_id
       LIMIT 1
       FOR UPDATE OF a SKIP LOCKED
     )
     RETURNING assignment_id, call_id`,
    [reviewerId, CLAIM_LIFETIME],
  );
  if (claimed.rows.length === 0) return null;
  const { assignment_id: assignmentId, call_id: callId } = claimed.rows[0];

  const [call, utterances, rules] = await Promise.all([
    pool.query<{ started_at: Date }>('SELECT started_at FROM calls WHERE call_id = $1', [callId]),
    pool.query<{
      id: string; // pg returns BIGINT as a string
      speaker: 'AGENT' | 'CUSTOMER';
      utterance: string;
      started_at: Date;
    }>(
      `SELECT id, speaker, utterance, started_at FROM utterances
       WHERE call_id = $1 ORDER BY started_at, id`,
      [callId],
    ),
    pool.query<{ rule_id: string; category: string; description: string }>(
      'SELECT rule_id, category, description FROM rule_catalog WHERE is_active ORDER BY rule_id',
    ),
  ]);

  return {
    assignmentId,
    callId,
    startedAt: call.rows[0].started_at.toISOString(),
    utterances: utterances.rows.map((u) => ({
      id: Number(u.id),
      speaker: u.speaker,
      utterance: u.utterance,
      startedAt: u.started_at.toISOString(),
    })),
    rules: rules.rows.map((r) => ({
      ruleId: r.rule_id,
      category: r.category,
      description: r.description,
    })),
  };
}

/**
 * Stores a review. Submitting again for the same assignment adds a correction;
 * earlier rows are never changed.
 */
export async function insertReview(
  pool: Pool,
  assignmentId: string,
  reviewerId: string,
  review: ReviewInput,
): Promise<SubmitResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // The lock stops the claim from passing to someone else while this is stored
    const assignment = await client.query<{ call_id: string; claimed_by: string | null }>(
      'SELECT call_id, claimed_by FROM review_assignments WHERE assignment_id = $1 FOR UPDATE',
      [assignmentId],
    );
    const { call_id: callId, claimed_by: claimedBy } = assignment.rows[0] ?? {};
    let failure: Exclude<SubmitResult['status'], 'created'> | null = null;
    if (!callId) {
      failure = 'not_found';
    } else if (claimedBy !== reviewerId) {
      failure = 'not_claimed';
    } else {
      const unknown = await client.query(
        `SELECT 1 FROM unnest($1::text[], $2::bigint[]) AS f (rule_id, utterance_id)
         WHERE (f.rule_id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM rule_catalog c WHERE c.rule_id = f.rule_id))
            OR (f.utterance_id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM utterances u
                                WHERE u.id = f.utterance_id AND u.call_id = $3))`,
        [review.findings.map((f) => f.ruleId), review.findings.map((f) => f.utteranceId), callId],
      );
      if (unknown.rows.length > 0) failure = 'unknown_rule_or_line';
    }
    if (failure) {
      await client.query('ROLLBACK');
      return { status: failure };
    }

    const inserted = await client.query<{ review_id: string }>(
      `INSERT INTO call_reviews (assignment_id, verdict, source, reviewer_id)
       VALUES ($1, $2, $3, $4) RETURNING review_id`,
      [assignmentId, review.verdict, review.source, reviewerId],
    );
    const reviewId = inserted.rows[0].review_id;
    for (const { ruleId, utteranceId, note } of review.findings) {
      await client.query(
        `INSERT INTO review_findings (review_id, call_id, rule_id, utterance_id, note)
         VALUES ($1, $2, $3, $4, $5)`,
        [reviewId, callId, ruleId, utteranceId, note],
      );
    }
    await client.query('COMMIT');
    return { status: 'created', reviewId: Number(reviewId) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
