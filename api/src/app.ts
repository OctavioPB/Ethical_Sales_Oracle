import express, { type Express } from 'express';
import type { Server as SocketServer } from 'socket.io';

import { metricsMiddleware, metricsHandler } from './middleware/metrics.js';
import { callsRouter } from './routes/calls.js';
import { feedbackRouter } from './routes/feedback.js';
import { reviewsRouter } from './routes/reviews.js';
import { createTestInjectRouter } from './routes/testInject.js';

export function createApp(io: SocketServer, nodeEnv: string): Express {
  const app = express();
  app.use(express.json());
  app.use(metricsMiddleware);

  // Health check — no auth required (used by k8s liveness probe)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', ts: new Date().toISOString() });
  });

  // Prometheus metrics — no auth, scraped by Prometheus only (network-level protection in prod)
  app.get('/metrics', metricsHandler);

  app.use('/api/calls', callsRouter);
  app.use('/api/feedback', feedbackRouter);
  app.use('/api/reviews', reviewsRouter);

  // Staging/test only: score injection endpoint for k6 load tests
  if (nodeEnv === 'staging' || nodeEnv === 'test') {
    app.use('/api/test', createTestInjectRouter(io));
    process.stdout.write(
      JSON.stringify({ level: 'warn', event: 'test_routes_enabled', nodeEnv }) + '\n',
    );
  }

  // 404 handler — structured JSON, no HTML. Must stay last: routes added after it are unreachable.
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}
