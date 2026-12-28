/**
 * RBAC audit tests — Sprint 7
 *
 * Exhaustively verifies every API endpoint's role-boundary enforcement.
 * Each test asserts the exact HTTP status for the three roles (supervisor,
 * compliance, agent) and the unauthenticated case.
 *
 * Role permission matrix (also documented in docs/security/rbac-matrix.md):
 *
 * Endpoint                          | supervisor | compliance | agent | none
 * ----------------------------------|-----------|------------|-------|-----
 * GET  /api/calls                   | 200        | 200        | 403   | 401
 * GET  /api/calls/:id               | 200/404    | 200/404    | 403   | 401
 * GET  /api/calls/:id/detail        | 200/404    | 200/404    | 403   | 401
 * GET  /api/calls/:id/report        | 403        | 200/404    | 403   | 401
 * POST /api/calls/:id/interventions | 201/404    | 403        | 403   | 401
 * POST /api/calls/:id/false-positive| 201        | 403        | 403   | 401
 * GET  /api/reviews/next            | 403        | 200/204    | 403   | 401
 * POST /api/reviews/:assignmentId   | 403        | 201        | 403   | 401
 */

import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock auth middleware ──────────────────────────────────────────────────────

type Role = 'supervisor' | 'compliance' | 'agent';

function makeAuthMiddleware(role: Role | null) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (role === null) return; // never calls next → 401 via the real requireAuth
    (req as Request & { auth: { sub: string; email: string; role: Role } }).auth = {
      sub: `test|${role}`,
      email: `${role}@test.eso`,
      role,
    };
    next();
  };
}

// Override requireAuth so we can inject any role without a real JWT
vi.mock('../middleware/auth.js', () => ({
  requireAuth: (roles?: Role[]) => (req: Request, res: Response, next: NextFunction) => {
    const auth = (req as Request & { auth?: { role: Role } }).auth;
    if (!auth) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }
    if (roles && !roles.includes(auth.role)) {
      res.status(403).json({ error: 'Insufficient role' });
      return;
    }
    next();
  },
  verifyToken: vi.fn(),
  extractBearerToken: vi.fn(),
}));

vi.mock('../store/callStore.js', () => ({
  getActiveCalls: vi.fn().mockReturnValue({ data: [], total: 0 }),
  getCall: vi.fn().mockReturnValue(undefined),
}));

vi.mock('../db/client.js', () => ({
  getPool: vi.fn(),
}));

vi.mock('../db/callDetailQueries.js', () => ({
  queryCallDetail: vi.fn().mockResolvedValue(null),
  queryCallReport: vi.fn().mockResolvedValue(null),
  insertIntervention: vi.fn().mockResolvedValue({
    id: 'int-1',
    callId: 'call-1',
    supervisorId: 'sup|1',
    action: 'NOTE',
    triggeredAt: new Date().toISOString(),
  }),
}));

vi.mock('../db/reviewQueries.js', () => ({
  claimNextReview: vi.fn().mockResolvedValue(null),
  insertReview: vi.fn().mockResolvedValue({ status: 'created', reviewId: 7 }),
}));

import { getPool } from '../db/client.js';
import { claimNextReview, insertReview } from '../db/reviewQueries.js';

import { callsRouter } from './calls.js';
import { reviewsRouter } from './reviews.js';

const CALL_ID = '00000000-0000-0000-0000-000000000001';

function buildApp(role: Role | null) {
  const app = express();
  app.use(express.json());
  if (role !== null) {
    app.use(makeAuthMiddleware(role));
  }
  app.use('/api/calls', callsRouter);
  app.use('/api/reviews', reviewsRouter);
  return app;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function get(role: Role | null, path: string) {
  return request(buildApp(role)).get(path);
}

async function post(role: Role | null, path: string, body = {}) {
  return request(buildApp(role)).post(path).send(body);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('RBAC — GET /api/calls', () => {
  it('supervisor: 200', async () => {
    expect((await get('supervisor', '/api/calls')).status).toBe(200);
  });
  it('compliance: 200', async () => {
    expect((await get('compliance', '/api/calls')).status).toBe(200);
  });
  it('agent: 403', async () => {
    expect((await get('agent', '/api/calls')).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await get(null, '/api/calls')).status).toBe(401);
  });
});

describe('RBAC — GET /api/calls/:id', () => {
  it('supervisor: 404 (not in store, but role OK)', async () => {
    expect((await get('supervisor', `/api/calls/${CALL_ID}`)).status).toBe(404);
  });
  it('compliance: 404', async () => {
    expect((await get('compliance', `/api/calls/${CALL_ID}`)).status).toBe(404);
  });
  it('agent: 403', async () => {
    expect((await get('agent', `/api/calls/${CALL_ID}`)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await get(null, `/api/calls/${CALL_ID}`)).status).toBe(401);
  });
});

describe('RBAC — GET /api/calls/:id/detail', () => {
  it('supervisor: 404 (not in DB, but role OK)', async () => {
    expect((await get('supervisor', `/api/calls/${CALL_ID}/detail`)).status).toBe(404);
  });
  it('compliance: 404', async () => {
    expect((await get('compliance', `/api/calls/${CALL_ID}/detail`)).status).toBe(404);
  });
  it('agent: 403', async () => {
    expect((await get('agent', `/api/calls/${CALL_ID}/detail`)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await get(null, `/api/calls/${CALL_ID}/detail`)).status).toBe(401);
  });
});

describe('RBAC — GET /api/calls/:id/report (compliance-only)', () => {
  it('compliance: 404 (not in DB, but role OK)', async () => {
    expect((await get('compliance', `/api/calls/${CALL_ID}/report`)).status).toBe(404);
  });
  it('supervisor: 403 — explicitly excluded from report endpoint', async () => {
    expect((await get('supervisor', `/api/calls/${CALL_ID}/report`)).status).toBe(403);
  });
  it('agent: 403', async () => {
    expect((await get('agent', `/api/calls/${CALL_ID}/report`)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await get(null, `/api/calls/${CALL_ID}/report`)).status).toBe(401);
  });
});

describe('RBAC — POST /api/calls/:id/interventions (supervisor-only)', () => {
  const body = { action: 'NOTE', note: 'RBAC test' };

  it('supervisor: 201 (mocked DB insert)', async () => {
    expect((await post('supervisor', `/api/calls/${CALL_ID}/interventions`, body)).status).toBe(
      201,
    );
  });
  it('compliance: 403 — cannot act on calls', async () => {
    expect((await post('compliance', `/api/calls/${CALL_ID}/interventions`, body)).status).toBe(
      403,
    );
  });
  it('agent: 403', async () => {
    expect((await post('agent', `/api/calls/${CALL_ID}/interventions`, body)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await post(null, `/api/calls/${CALL_ID}/interventions`, body)).status).toBe(401);
  });
  it('supervisor: 400 on invalid action', async () => {
    const res = await post('supervisor', `/api/calls/${CALL_ID}/interventions`, {
      action: 'DELETE_EVERYTHING',
    });
    expect(res.status).toBe(400);
  });
});

describe('RBAC — POST /api/calls/:id/false-positive (supervisor-only)', () => {
  const PATH = `/api/calls/${CALL_ID}/false-positive`;
  const query = vi.fn();

  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [{ id: 'flag-1', flagged_at: '2026-05-20' }] });
    vi.mocked(getPool).mockReturnValue({ query } as unknown as ReturnType<typeof getPool>);
  });

  it('supervisor: 201, and the named rules are stored', async () => {
    const res = await post('supervisor', PATH, { ruleIds: ['PP-001'], reason: 'misheard' });
    expect(res.status).toBe(201);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO false_positive_flags'),
      [CALL_ID, 'test|supervisor', 'misheard', ['PP-001']],
    );
  });
  it('compliance: 403', async () => {
    expect((await post('compliance', PATH)).status).toBe(403);
  });
  it('agent: 403', async () => {
    expect((await post('agent', PATH)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await post(null, PATH)).status).toBe(401);
  });
});

describe('RBAC — GET /api/reviews/next (compliance-only)', () => {
  const PATH = '/api/reviews/next';

  it('compliance: 204 when no call is waiting', async () => {
    expect((await get('compliance', PATH)).status).toBe(204);
  });
  it('supervisor: 403', async () => {
    expect((await get('supervisor', PATH)).status).toBe(403);
  });
  it('agent: 403', async () => {
    expect((await get('agent', PATH)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await get(null, PATH)).status).toBe(401);
  });
  it('refused requests claim nothing', async () => {
    vi.mocked(claimNextReview).mockClear();
    await get('supervisor', PATH);
    expect(claimNextReview).not.toHaveBeenCalled();
  });
});

describe('RBAC — POST /api/reviews/:assignmentId (compliance-only)', () => {
  const PATH = `/api/reviews/${CALL_ID}`;
  const body = { verdict: 'CLEAN', source: 'TRANSCRIPT' };

  it('compliance: 201, stored under the reviewer in the token', async () => {
    vi.mocked(getPool).mockReturnValue({} as unknown as ReturnType<typeof getPool>);
    const res = await post('compliance', PATH, { ...body, reviewerId: 'someone-else' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ reviewId: 7 });
    expect(insertReview).toHaveBeenCalledWith(expect.anything(), CALL_ID, 'test|compliance', {
      ...body,
      findings: [],
    });
  });
  it('supervisor: 403', async () => {
    expect((await post('supervisor', PATH, body)).status).toBe(403);
  });
  it('agent: 403', async () => {
    expect((await post('agent', PATH, body)).status).toBe(403);
  });
  it('unauthenticated: 401', async () => {
    expect((await post(null, PATH, body)).status).toBe(401);
  });
  it.each([
    ['a violation without a finding', { verdict: 'VIOLATION', source: 'TRANSCRIPT' }],
    ['no source', { verdict: 'CLEAN' }],
    [
      'a clean call with a finding',
      { ...body, findings: [{ ruleId: null, utteranceId: null, note: '' }] },
    ],
    [
      'a finding that does not say which rule',
      { verdict: 'VIOLATION', source: 'TRANSCRIPT', findings: [{ utteranceId: 1 }] },
    ],
  ])('compliance: 400 on %s', async (_, invalid) => {
    expect((await post('compliance', PATH, invalid)).status).toBe(400);
  });
  it.each([
    ['not_found', 404],
    ['not_claimed', 409],
    ['unknown_rule_or_line', 400],
  ] as const)('compliance: %s becomes %i', async (status, code) => {
    vi.mocked(insertReview).mockResolvedValueOnce({ status });
    expect((await post('compliance', PATH, body)).status).toBe(code);
  });
  it('compliance: 404 on an ID that is not a UUID', async () => {
    expect((await post('compliance', '/api/reviews/1', body)).status).toBe(404);
  });
});
