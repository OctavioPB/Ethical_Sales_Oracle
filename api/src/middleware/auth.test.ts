import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEMO_TOKEN, verifyToken } from './auth.js';

vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(),
  jwtVerify: vi.fn().mockRejectedValue(new Error('invalid token')),
}));

describe('demo token', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['development', 'test'])('signs in as a supervisor in %s', async (nodeEnv) => {
    vi.stubEnv('NODE_ENV', nodeEnv);

    await expect(verifyToken(DEMO_TOKEN)).resolves.toMatchObject({ role: 'supervisor' });
  });

  it.each(['staging', 'production', '', undefined])(
    'is refused when NODE_ENV is %s',
    async (nodeEnv) => {
      vi.stubEnv('NODE_ENV', nodeEnv);

      await expect(verifyToken(DEMO_TOKEN)).rejects.toThrow('invalid token');
    },
  );

  it('does not let other tokens through in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    await expect(verifyToken('something-else')).rejects.toThrow('invalid token');
  });
});
