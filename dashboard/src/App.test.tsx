import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import App from './App';

describe('login screen', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers the demo login on the dev server', () => {
    vi.stubEnv('DEV', true);
    render(<App />);

    expect(screen.getByRole('button', { name: 'Try demo' })).toBeInTheDocument();
  });

  it('offers only Auth0 in built versions', () => {
    vi.stubEnv('DEV', false);
    render(<App />);

    expect(screen.getByRole('button', { name: 'Sign in with Auth0' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try demo' })).not.toBeInTheDocument();
    expect(screen.queryByText(/no Auth0 required/)).not.toBeInTheDocument();
  });
});
