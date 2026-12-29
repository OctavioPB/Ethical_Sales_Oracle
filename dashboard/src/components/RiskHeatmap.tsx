import React, { useCallback } from 'react';

import { Eyebrow } from './Eyebrow';
import { RiskBadge } from './RiskBadge';

import type { AppSettings } from '@/hooks/useSettings';
import type { CallScore, RiskLevel } from '@/types';

interface CellColors {
  border: string;
  scoreText: string;
  topAccent: string;
}

const CELL_COLORS: Record<RiskLevel, CellColors> = {
  LOW: {
    border: 'var(--risk-low-dot)',
    scoreText: 'var(--risk-low-text)',
    topAccent: 'var(--risk-low-dot)',
  },
  MEDIUM: {
    border: 'var(--risk-med-dot)',
    scoreText: 'var(--risk-med-text)',
    topAccent: 'var(--risk-med-dot)',
  },
  HIGH: {
    border: 'var(--risk-high-dot)',
    scoreText: 'var(--risk-high-text)',
    topAccent: 'var(--risk-high-dot)',
  },
  CRITICAL: {
    border: 'var(--risk-crit-bg)',
    scoreText: 'var(--risk-crit-bg)',
    topAccent: 'var(--risk-crit-bg)',
  },
};

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

interface HeatmapCellProps {
  call: CallScore;
  onSelect: (callId: string) => void;
  faded: boolean;
}

function HeatmapCell({ call, onSelect, faded }: HeatmapCellProps) {
  const { border, scoreText, topAccent } = CELL_COLORS[call.riskLevel];

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(call.callId);
      }
    },
    [call.callId, onSelect],
  );

  const shortId = call.callId.slice(-8).toUpperCase();
  const agent = call.agentId ?? 'AGT-???';
  const desk = call.deskId ? ` · ${call.deskId.toUpperCase()}` : '';
  const rulesOnly = call.llmScore === null;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Call ${shortId}, agent ${agent}, risk level ${call.riskLevel}, score ${call.score}${rulesOnly ? ', based on rules only' : ''}. Press Enter to view details.`}
      onClick={() => onSelect(call.callId)}
      onKeyDown={handleKeyDown}
      style={{
        position: 'relative',
        opacity: faded ? 0.5 : 1,
        backgroundColor: 'var(--white)',
        borderRadius: 12,
        boxShadow: '0 1px 4px rgba(0,51,102,0.08)',
        cursor: 'pointer',
        overflow: 'hidden',
        transition: 'box-shadow 0.15s, transform 0.1s',
        outline: 'none',
        border: `1px solid var(--primary-10)`,
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLDivElement).style.boxShadow =
          `0 4px 16px rgba(0,51,102,0.14), 0 0 0 2px ${border}`;
        (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-1px)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = '0 1px 4px rgba(0,51,102,0.08)';
        (e.currentTarget as HTMLDivElement).style.transform = 'translateY(0)';
      }}
    >
      {/* Top accent bar — 3px solid, risk level color */}
      <div aria-hidden="true" style={{ height: 3, backgroundColor: topAccent, width: '100%' }} />

      <div style={{ padding: '16px 18px' }}>
        {/* Score — large Fraunces number */}
        <div
          aria-hidden="true"
          style={{
            fontFamily: 'var(--fd)',
            fontSize: 44,
            fontWeight: 300,
            color: scoreText,
            lineHeight: 1,
            marginBottom: 8,
          }}
        >
          {call.score}
        </div>

        {/* Risk badge */}
        <div style={{ marginBottom: 12 }}>
          <RiskBadge level={call.riskLevel} compact />
        </div>

        {/* Call metadata */}
        <div
          style={{
            fontFamily: 'var(--fb)',
            fontSize: 11,
            color: 'var(--mid)',
            lineHeight: 1.6,
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--dark)', marginBottom: 2 }}>
            {agent}
            {desk}
          </div>
          <div>
            Call <span style={{ fontFamily: 'Courier New', fontSize: 10 }}>…{shortId}</span>
          </div>
          <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between' }}>
            <span>
              {call.eventCount} event{call.eventCount !== 1 ? 's' : ''}
              {rulesOnly && ' · Rules only'}
            </span>
            <span>{formatTimestamp(call.scoredAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RiskHeatmapProps {
  calls: CallScore[];
  onCallSelect: (callId: string) => void;
  isLoading?: boolean;
  sortBy?: AppSettings['heatmapSortBy'];
  showLowRisk?: boolean;
  /** Calls below this score are faded, not hidden. */
  highlightMinScore?: number;
}

const SORTERS: Record<AppSettings['heatmapSortBy'], (a: CallScore, b: CallScore) => number> = {
  score: (a, b) => b.score - a.score,
  time: (a, b) => Date.parse(b.scoredAt) - Date.parse(a.scoredAt),
  // Calls without an agent go last; an agent's riskiest call comes first
  agent: (a, b) =>
    Number(!a.agentId) - Number(!b.agentId) ||
    (a.agentId ?? '').localeCompare(b.agentId ?? '') ||
    b.score - a.score,
};

/**
 * Call risk heatmap — a responsive grid of call cards colour-coded by risk level.
 *
 * Accessibility:
 *   - Each cell has role="button" with a descriptive aria-label
 *   - Enter / Space activates the cell
 *   - Tab order follows document order (grid flow)
 *   - Focus ring uses the brand gold (:focus-visible in tokens.css)
 */
export function RiskHeatmap({
  calls,
  onCallSelect,
  isLoading = false,
  sortBy = 'score',
  showLowRisk = true,
  highlightMinScore = 0,
}: RiskHeatmapProps) {
  const sorted = calls.filter((c) => showLowRisk || c.riskLevel !== 'LOW').sort(SORTERS[sortBy]);
  const hiddenCount = calls.length - sorted.length;

  return (
    <section aria-labelledby="heatmap-heading">
      <Eyebrow>Scored calls</Eyebrow>
      <h2
        id="heatmap-heading"
        style={{
          fontFamily: 'var(--fd)',
          fontSize: 22,
          fontWeight: 300,
          color: 'var(--dark)',
          marginBottom: 20,
        }}
      >
        Call risk <em style={{ fontStyle: 'italic' }}>heatmap</em>
      </h2>

      {isLoading && calls.length === 0 && (
        <p
          role="status"
          aria-live="polite"
          style={{ fontFamily: 'var(--fb)', fontSize: 14, color: 'var(--mid)', padding: '48px 0' }}
        >
          Connecting to the server…
        </p>
      )}

      {!isLoading && calls.length === 0 && (
        <p
          role="status"
          aria-live="polite"
          style={{ fontFamily: 'var(--fb)', fontSize: 14, color: 'var(--mid)', padding: '48px 0' }}
        >
          No scored calls yet. Calls appear after they end.
        </p>
      )}

      {hiddenCount > 0 && (
        <p
          style={{
            fontFamily: 'var(--fb)',
            fontSize: 12,
            color: 'var(--mid)',
            marginBottom: 16,
          }}
        >
          {hiddenCount} low-risk {hiddenCount === 1 ? 'call' : 'calls'} hidden by your settings.
        </p>
      )}

      {sorted.length > 0 && (
        <div
          role="grid"
          aria-label={`Risk heatmap — ${sorted.length} scored call${sorted.length !== 1 ? 's' : ''}`}
          aria-rowcount={Math.ceil(sorted.length / 4)}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
            gap: 16,
          }}
        >
          {sorted.map((call) => (
            <div key={call.callId} role="gridcell">
              <HeatmapCell
                call={call}
                onSelect={onCallSelect}
                faded={call.score < highlightMinScore}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
