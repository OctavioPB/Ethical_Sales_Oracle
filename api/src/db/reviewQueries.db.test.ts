/**
 * Runs the review queries against a real PostgreSQL with the project schema.
 * Skipped unless ESO_TEST_DATABASE_URL is set.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { claimNextReview, insertReview, type ReviewInput } from './reviewQueries.js';

const url = process.env.ESO_TEST_DATABASE_URL;
// Before any real data, so these assignments are always first in the queue
const DAY = '2001-01-01';
const ANA = 'review-test|ana';
const BEN = 'review-test|ben';
const CLEAN: ReviewInput = { verdict: 'CLEAN', source: 'TRANSCRIPT', findings: [] };

describe.skipIf(!url)('review queries (PostgreSQL)', () => {
  let pool: pg.Pool;

  async function cleanUp() {
    const mine = `(SELECT assignment_id FROM review_assignments WHERE call_date = '${DAY}')`;
    await pool.query(`
      DELETE FROM review_findings WHERE call_id IN
        (SELECT call_id FROM review_assignments WHERE call_date = '${DAY}');
      DELETE FROM call_reviews WHERE assignment_id IN ${mine};
      DELETE FROM review_assignments WHERE call_date = '${DAY}';
      DELETE FROM review_rounds WHERE call_date = '${DAY}';
      DELETE FROM utterances WHERE call_id IN (SELECT call_id FROM calls WHERE desk_id = 'desk_rq');
      DELETE FROM calls WHERE desk_id = 'desk_rq';
      DELETE FROM rule_catalog WHERE rule_id = 'ZZ-001';
      -- A test can also claim a call that was already waiting; an open claim would come first
      UPDATE review_assignments SET claimed_by = NULL, claimed_at = NULL
      WHERE claimed_by IN ('${ANA}', '${BEN}');
    `);
  }

  async function addCall(slots = [1]): Promise<{ assignments: string[]; lineId: number }> {
    const callId = randomUUID();
    await pool.query(
      `INSERT INTO calls (call_id, region, desk_id, agent_id, started_at)
       VALUES ($1, 'EU', 'desk_rq', 'agent-secret', $2)`,
      [callId, DAY],
    );
    const line = await pool.query<{ id: string }>(
      `INSERT INTO utterances (call_id, speaker, utterance, started_at, ended_at)
       VALUES ($1, 'AGENT', 'Hello', $2, $2) RETURNING id`,
      [callId, DAY],
    );
    const assignments: string[] = [];
    for (const slot of slots) {
      const res = await pool.query<{ assignment_id: string }>(
        `INSERT INTO review_assignments
           (call_id, call_date, queue, slot, sampling_probability, score)
         VALUES ($1, $2, 'RANDOM', $3, 0.05, 17) RETURNING assignment_id`,
        [callId, DAY, slot],
      );
      assignments.push(res.rows[0].assignment_id);
    }
    return { assignments, lineId: Number(line.rows[0].id) };
  }

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: url });
  });
  beforeEach(async () => {
    await cleanUp();
    await pool.query(`
      INSERT INTO review_rounds (call_date, random_rate, unflagged_call_count,
                                 flagged_call_count, unreviewable_call_count)
      VALUES ('${DAY}', 0.05, 1, 0, 0);
      INSERT INTO rule_catalog VALUES ('ZZ-001', 'PRESSURE_TACTIC', 'Test rule', TRUE);
    `);
  });
  afterEach(cleanUp);
  afterAll(() => pool.end());

  it('returns the transcript without anything that reveals what ESO thought', async () => {
    const { assignments, lineId } = await addCall();
    const task = await claimNextReview(pool, ANA);

    expect(task).toMatchObject({
      assignmentId: assignments[0],
      utterances: [{ id: lineId, speaker: 'AGENT', utterance: 'Hello' }],
    });
    expect(Object.keys(task ?? {}).sort()).toEqual([
      'assignmentId',
      'callId',
      'rules',
      'startedAt',
      'utterances',
    ]);
    expect(Object.keys(task?.utterances[0] ?? {}).sort()).toEqual([
      'id',
      'speaker',
      'startedAt',
      'utterance',
    ]);
  });

  it('keeps an open call with its reviewer and gives others a different one', async () => {
    await addCall();
    await addCall();
    const first = await claimNextReview(pool, ANA);

    expect((await claimNextReview(pool, ANA))?.assignmentId).toBe(first?.assignmentId);
    const other = await claimNextReview(pool, BEN);
    expect(other).not.toBeNull();
    expect(other?.assignmentId).not.toBe(first?.assignmentId);
  });

  it('passes an abandoned call on, and refuses the late review', async () => {
    const { assignments } = await addCall();
    await claimNextReview(pool, ANA);
    await pool.query(
      `UPDATE review_assignments SET claimed_at = NOW() - INTERVAL '5 hours'
       WHERE assignment_id = $1`,
      [assignments[0]],
    );

    expect((await claimNextReview(pool, BEN))?.assignmentId).toBe(assignments[0]);
    expect(await insertReview(pool, assignments[0], ANA, CLEAN)).toEqual({
      status: 'not_claimed',
    });
  });

  it('never gives both reviews of a call to the same person', async () => {
    const { assignments } = await addCall([1, 2]);
    const first = await claimNextReview(pool, ANA);
    await insertReview(pool, first?.assignmentId ?? '', ANA, CLEAN);

    expect(assignments).not.toContain((await claimNextReview(pool, ANA))?.assignmentId);
    const second = await claimNextReview(pool, BEN);
    expect(assignments).toContain(second?.assignmentId);
    expect(second?.assignmentId).not.toBe(first?.assignmentId);
  });

  it('stores a review with findings, and a correction as a new row', async () => {
    const { assignments, lineId } = await addCall();
    await claimNextReview(pool, ANA);
    const violation: ReviewInput = {
      verdict: 'VIOLATION',
      source: 'RECORDING',
      findings: [
        { ruleId: 'ZZ-001', utteranceId: lineId, note: 'pushy' },
        { ruleId: null, utteranceId: null, note: '' },
      ],
    };

    expect((await insertReview(pool, assignments[0], ANA, violation)).status).toBe('created');
    expect((await insertReview(pool, assignments[0], ANA, CLEAN)).status).toBe('created');
    const stored = await pool.query(
      `SELECT r.verdict, r.source, r.reviewer_id, COUNT(f.id)::int AS findings
       FROM call_reviews r LEFT JOIN review_findings f USING (review_id)
       WHERE r.assignment_id = $1 GROUP BY r.review_id ORDER BY r.review_id`,
      [assignments[0]],
    );
    expect(stored.rows).toEqual([
      { verdict: 'VIOLATION', source: 'RECORDING', reviewer_id: ANA, findings: 2 },
      { verdict: 'CLEAN', source: 'TRANSCRIPT', reviewer_id: ANA, findings: 0 },
    ]);
  });

  it('refuses unknown rules, lines of another call and unknown assignments', async () => {
    const mine = await addCall();
    const other = await addCall();
    await pool.query(
      `UPDATE review_assignments SET claimed_by = '${ANA}' WHERE assignment_id = $1`,
      [mine.assignments[0]],
    );
    const withFinding = (ruleId: string | null, utteranceId: number | null) =>
      insertReview(pool, mine.assignments[0], ANA, {
        verdict: 'VIOLATION',
        source: 'TRANSCRIPT',
        findings: [{ ruleId, utteranceId, note: '' }],
      });

    expect(await withFinding('ZZ-999', null)).toEqual({ status: 'unknown_rule_or_line' });
    expect(await withFinding(null, other.lineId)).toEqual({ status: 'unknown_rule_or_line' });
    expect(await insertReview(pool, randomUUID(), ANA, CLEAN)).toEqual({ status: 'not_found' });
  });
});
