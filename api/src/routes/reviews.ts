import { Router } from 'express';
import type { Response } from 'express';
import { z } from 'zod';

import { getPool } from '../db/client.js';
import { claimNextReview, insertReview } from '../db/reviewQueries.js';
import { requireAuth } from '../middleware/auth.js';
import type { TokenPayload } from '../middleware/auth.js';

const router: Router = Router();

const FindingSchema = z.object({
  // null means "no rule covers this"
  ruleId: z
    .string()
    .regex(/^[A-Z]{2}-\d{3}$/)
    .nullable(),
  // null means there is no single line, for example because something was not said
  utteranceId: z.number().int().positive().nullable(),
  note: z.string().trim().max(500).default(''),
});

const ReviewSchema = z
  .object({
    verdict: z.enum(['VIOLATION', 'CLEAN', 'UNSURE']),
    source: z.enum(['TRANSCRIPT', 'RECORDING']),
    findings: z.array(FindingSchema).max(20).default([]),
  })
  .refine((r) => r.verdict !== 'VIOLATION' || r.findings.length > 0, {
    path: ['findings'],
    message: 'A violation needs at least one finding',
  })
  .refine((r) => r.verdict !== 'CLEAN' || r.findings.length === 0, {
    path: ['findings'],
    message: 'A clean call cannot have findings',
  });

function serverError(res: Response, event: string, err: unknown): void {
  process.stderr.write(JSON.stringify({ level: 'error', event, error: String(err) }) + '\n');
  res.status(500).json({ error: 'Internal server error' });
}

// GET /api/reviews/next — claims a call for the reviewer. 204 when nothing is waiting.
router.get('/next', requireAuth(['compliance']), async (req, res): Promise<void> => {
  const auth = (req as typeof req & { auth: TokenPayload }).auth;
  try {
    const task = await claimNextReview(getPool(), auth.sub);
    res.set('Cache-Control', 'no-store');
    if (task) res.json(task);
    else res.status(204).end();
  } catch (err) {
    serverError(res, 'review_claim_error', err);
  }
});

// POST /api/reviews/:assignmentId — stores the verdict. Posting again adds a correction.
router.post('/:assignmentId', requireAuth(['compliance']), async (req, res): Promise<void> => {
  const auth = (req as typeof req & { auth: TokenPayload }).auth;
  const assignmentId = z.guid().safeParse(req.params.assignmentId);
  if (!assignmentId.success) {
    res.status(404).json({ error: 'Assignment not found' });
    return;
  }
  const parsed = ReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await insertReview(getPool(), assignmentId.data, auth.sub, parsed.data);
    switch (result.status) {
      case 'created':
        res.status(201).json({ reviewId: result.reviewId });
        break;
      case 'not_found':
        res.status(404).json({ error: 'Assignment not found' });
        break;
      case 'not_claimed':
        res.status(409).json({ error: 'This call is assigned to another reviewer' });
        break;
      case 'unknown_rule_or_line':
        res.status(400).json({ error: 'A finding names an unknown rule or transcript line' });
        break;
    }
  } catch (err) {
    serverError(res, 'review_submit_error', err);
  }
});

export { router as reviewsRouter };
