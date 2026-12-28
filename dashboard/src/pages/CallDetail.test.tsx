import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CallDetailPage } from './CallDetail';

let role = 'supervisor';

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ token: 'tok', hasRole: (r: string) => r === role }),
}));

vi.mock('@/hooks/useCallDetail', () => ({
  useCallDetail: () => ({
    detail: {
      call: {
        callId: 'call-1',
        score: 90,
        riskLevel: 'CRITICAL',
        deterministicScore: 90,
        llmScore: 80,
      },
      utterances: [],
      riskEvents: [],
      rationale: null,
      promptVersion: null,
      model: null,
      interventions: [],
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

describe('CallDetailPage false-positive flag', () => {
  beforeEach(() => {
    role = 'supervisor';
  });

  it('is available to supervisors', () => {
    render(<CallDetailPage callId="call-1" onBack={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Flag as false positive' })).toBeInTheDocument();
  });

  it('is hidden from compliance, which the API would reject', () => {
    role = 'compliance';
    render(<CallDetailPage callId="call-1" onBack={vi.fn()} />);
    expect(
      screen.queryByRole('button', { name: 'Flag as false positive' }),
    ).not.toBeInTheDocument();
  });
});
