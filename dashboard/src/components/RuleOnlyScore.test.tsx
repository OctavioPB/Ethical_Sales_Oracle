import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RationalePanel } from './RationalePanel';
import { RiskHeatmap } from './RiskHeatmap';

import type { CallScore } from '@/types';

function call(llmScore: number | null): CallScore {
  return {
    callId: 'call-12345678',
    score: 30,
    riskLevel: 'LOW',
    deterministicScore: 30,
    llmScore,
    eventCount: 1,
    scoredAt: '2026-05-20T09:30:00.000Z',
    schemaVersion: '1.0.0',
  };
}

function renderPanel(llmScore: number | null) {
  render(
    <RationalePanel
      detail={{
        call: call(llmScore),
        utterances: [],
        riskEvents: [],
        rationale: null,
        promptVersion: null,
        model: null,
        interventions: [],
      }}
    />,
  );
}

describe('scores without LLM analysis', () => {
  it('are explained in the rationale panel', () => {
    renderPanel(null);
    expect(screen.getByText('LLM score: Unavailable')).toBeInTheDocument();
    expect(screen.getByText(/based on the detection rules only/)).toBeInTheDocument();
  });

  it('are marked in the heatmap, also for screen readers', () => {
    render(<RiskHeatmap calls={[call(null)]} onCallSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: /based on rules only/ })).toHaveTextContent(
      'Rules only',
    );
  });

  it('are not confused with an LLM score of 0', () => {
    renderPanel(0);
    render(<RiskHeatmap calls={[call(0)]} onCallSelect={vi.fn()} />);
    expect(screen.getByText('LLM score: 0')).toBeInTheDocument();
    expect(screen.queryByText(/rules only/i)).not.toBeInTheDocument();
  });
});
