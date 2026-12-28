import type { Server as SocketServer } from 'socket.io';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from './app.js';

const payload = {
  callId: 'de000001-0000-4000-8000-000000000001',
  score: 90,
  deterministicScore: 85,
  llmScore: 90,
  eventCount: 2,
};

function setup(nodeEnv: string) {
  const emit = vi.fn();
  return { app: createApp({ emit } as unknown as SocketServer, nodeEnv), emit };
}

describe('POST /api/test/inject-score', () => {
  it.each(['staging', 'test'])('stores and broadcasts the score in %s', async (nodeEnv) => {
    const { app, emit } = setup(nodeEnv);

    const res = await request(app).post('/api/test/inject-score').send(payload);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ callId: payload.callId, riskLevel: 'CRITICAL' });
    expect(emit).toHaveBeenCalledWith('callScore', expect.objectContaining(payload));
  });

  it('rejects an invalid payload', async () => {
    const { app, emit } = setup('test');

    const res = await request(app)
      .post('/api/test/inject-score')
      .send({ ...payload, score: 101 });

    expect(res.status).toBe(400);
    expect(emit).not.toHaveBeenCalled();
  });

  it.each(['production', 'development'])('is not available in %s', async (nodeEnv) => {
    const { app, emit } = setup(nodeEnv);

    const res = await request(app).post('/api/test/inject-score').send(payload);

    expect(res.status).toBe(404);
    expect(emit).not.toHaveBeenCalled();
  });
});

it('returns JSON 404 for unknown routes', async () => {
  const res = await request(setup('test').app).get('/nope');

  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
