import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('CallDetailPage report export', () => {
  const fetchMock = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');

  beforeEach(() => {
    role = 'compliance';
    fetchMock.mockReset();
    click.mockReset().mockImplementation(() => undefined);
    vi.stubGlobal('fetch', fetchMock);
    // jsdom does not implement object URLs
    URL.createObjectURL = vi.fn(() => 'blob:report');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the token and downloads the report', async () => {
    fetchMock.mockResolvedValue(new Response('{"callId":"call-1"}'));
    render(<CallDetailPage callId="call-1" onBack={vi.fn()} />);
    await userEvent.click(screen.getByTestId('export-report-btn'));

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/calls/call-1/report'),
      expect.objectContaining({ headers: { Authorization: 'Bearer tok' } }),
    );
    expect(click).toHaveBeenCalledOnce();
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('eso-report-call-1.json');
    expect(link.href).toBe('blob:report');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error and downloads nothing when the API refuses', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"Insufficient role"}', { status: 403 }));
    render(<CallDetailPage callId="call-1" onBack={vi.fn()} />);
    await userEvent.click(screen.getByTestId('export-report-btn'));

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be exported (HTTP 403)');
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByTestId('export-report-btn')).toBeEnabled();
  });

  it('is hidden from supervisors, which the API would reject', () => {
    role = 'supervisor';
    render(<CallDetailPage callId="call-1" onBack={vi.fn()} />);
    expect(screen.queryByTestId('export-report-btn')).not.toBeInTheDocument();
  });
});
