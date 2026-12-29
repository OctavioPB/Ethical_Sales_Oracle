import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Nav } from './Nav';

import type { AuthUser } from '@/types';

const auth = vi.hoisted(() => ({ role: 'supervisor' }));
vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { sub: 'u', email: 'user@eso.internal', role: auth.role },
    hasRole: (role: AuthUser['role']) => role === auth.role,
    logout: () => undefined,
  }),
}));

// Every entry must lead to a page that has something on it
describe('menu', () => {
  it.each([
    ['supervisor', ['Dashboard', 'Settings', 'Info']],
    ['compliance', ['Dashboard', 'Reviews', 'Settings', 'Info']],
  ])('shows a %s only the pages they can use', (role, expected) => {
    auth.role = role;
    render(
      <Nav currentPage="dashboard" onNavigate={() => undefined} isConnected isPolling={false} />,
    );

    const labels = within(screen.getByRole('navigation'))
      .getAllByRole('button')
      .map((b) => b.textContent)
      .filter((label) => !/sign out/i.test(label ?? ''));
    expect(labels).toEqual(expected);
  });
});
