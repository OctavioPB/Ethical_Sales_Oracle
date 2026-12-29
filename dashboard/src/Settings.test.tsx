import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';

import { playChime } from '@/hooks/useAlertSound';
import type { CallScore, RiskAlert } from '@/types';

const { io, socket, handlers } = vi.hoisted(() => {
  const handlers: Record<string, (payload?: unknown) => void> = {};
  const socket = {
    on: (event: string, handler: (payload?: unknown) => void) => {
      handlers[event] = handler;
    },
    disconnect: vi.fn(),
  };
  return { io: vi.fn(() => socket), socket, handlers };
});
vi.mock('socket.io-client', () => ({ io }));
vi.mock('@/hooks/useAlertSound', async (original) => {
  const actual = await original<typeof import('@/hooks/useAlertSound')>();
  return { ...actual, playChime: vi.fn(actual.playChime) };
});

const call = (
  callId: string,
  score: number,
  riskLevel: CallScore['riskLevel'],
  agentId: string | undefined,
  minute: number,
): CallScore => ({
  callId,
  score,
  riskLevel,
  agentId,
  deterministicScore: score,
  llmScore: score,
  eventCount: 1,
  scoredAt: `2026-01-01T10:0${minute}:00Z`,
  schemaVersion: '1.0',
});
const CALLS = [
  call('call-low', 20, 'LOW', 'agent-b', 3),
  call('call-critical', 95, 'CRITICAL', 'agent-c', 1),
  call('call-medium', 50, 'MEDIUM', undefined, 4),
  call('call-high', 70, 'HIGH', 'agent-a', 2),
];
const alert = (eventId: string, confidence: number): RiskAlert => ({
  eventId,
  confidence,
  callId: 'call-high',
  ruleId: 'RULE_1',
  category: 'PRESSURE_TACTIC',
  matchedPhrase: `phrase ${eventId}`,
  speaker: 'AGENT',
  triggeredAt: '2026-01-01T10:00:00Z',
});

const fetchMock = vi.fn(() =>
  Promise.resolve({ ok: true, json: () => Promise.resolve({ data: CALLS }) }),
);
const oscillatorStart = vi.fn();

const go = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const scores = () =>
  screen
    .getAllByRole('gridcell')
    .map((cell) =>
      Number(/score (\d+)/.exec(within(cell).getByRole('button').ariaLabel ?? '')?.[1]),
    );
const send = async (event: string, payload?: unknown) => {
  await act(async () => {
    handlers[event](payload);
    await vi.advanceTimersByTimeAsync(0);
  });
};
const signIn = async () => {
  render(<App />);
  go('Try demo');
  await send('connect');
};

describe('settings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('DEV', true);
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sorts by score, time or agent', async () => {
    await signIn();
    expect(scores()).toEqual([95, 70, 50, 20]);

    go('Settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Time' }));
    go('Dashboard');
    expect(scores()).toEqual([50, 20, 70, 95]);

    go('Settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Agent' }));
    go('Dashboard');
    expect(scores()).toEqual([70, 20, 95, 50]);
  });

  it('hides low-risk calls, says so, and still counts them', async () => {
    await signIn();
    go('Settings');
    fireEvent.click(screen.getByRole('switch', { name: 'Show low-risk calls' }));
    go('Dashboard');

    expect(scores()).toEqual([95, 70, 50]);
    expect(screen.getByText('1 low-risk call hidden by your settings.')).toBeInTheDocument();
    expect(screen.getByLabelText('Scored calls: 4')).toBeInTheDocument();
  });

  it('fades calls below the minimum score without hiding them', async () => {
    await signIn();
    go('Settings');
    fireEvent.change(screen.getByLabelText('Minimum risk score to highlight'), {
      target: { value: '70' },
    });
    go('Dashboard');

    expect(
      screen.getAllByRole('gridcell').map((c) => within(c).getByRole('button').style.opacity),
    ).toEqual(['1', '1', '0.5', '0.5']);
  });

  it('filters alerts by confidence, says how many are hidden, and keeps them', async () => {
    await signIn();
    await send('riskAlert', alert('certain', 1));
    await send('riskAlert', alert('likely', 0.92));
    go('Settings');
    fireEvent.change(screen.getByLabelText('Minimum rule confidence'), { target: { value: '95' } });
    go('Dashboard');

    expect(screen.getByText('"phrase certain"')).toBeInTheDocument();
    expect(screen.queryByText('"phrase likely"')).not.toBeInTheDocument();
    expect(screen.getByText('1 hidden by your confidence setting.')).toBeInTheDocument();
  });

  it('chimes only for new alerts that the feed shows, on any page', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        currentTime = 0;
        createOscillator = () => ({
          frequency: {},
          connect: (node: unknown) => node,
          start: oscillatorStart,
          stop: () => undefined,
        });
        createGain = () => ({
          gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
          connect: (node: unknown) => node,
        });
      },
    );
    const chimes = async (step: () => unknown) => {
      vi.advanceTimersByTime(5_000); // past the gap between chimes
      oscillatorStart.mockClear();
      await step();
      return oscillatorStart.mock.calls.length > 0;
    };
    await signIn();
    expect(await chimes(() => send('riskAlert', alert('while-off', 1)))).toBe(false);

    go('Settings');
    const confidence = screen.getByLabelText('Minimum rule confidence');
    fireEvent.change(confidence, { target: { value: '95' } });
    // Turning it on plays the sound once, but not for the alert that came before
    fireEvent.click(screen.getByRole('switch', { name: 'Sound alerts' }));
    expect(playChime).toHaveBeenCalledTimes(1);

    expect(await chimes(() => send('riskAlert', alert('filtered', 0.92)))).toBe(false);
    expect(await chimes(() => send('riskAlert', alert('shown', 1)))).toBe(true);
    expect(await chimes(() => send('riskAlert', alert('shown', 1)))).toBe(false);
    // Neither a lower filter nor opening the dashboard replays old alerts
    expect(
      await chimes(() => {
        fireEvent.change(confidence, { target: { value: '70' } });
        go('Dashboard');
      }),
    ).toBe(false);
  });

  it('polls at the chosen interval without reconnecting', async () => {
    await signIn();
    await send('disconnect');
    expect(screen.getByRole('alert')).toHaveTextContent('every 30 seconds');

    go('Settings');
    fireEvent.click(screen.getByRole('radio', { name: '2 min' }));
    go('Dashboard');
    expect(screen.getByRole('alert')).toHaveTextContent('every 120 seconds');

    fetchMock.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(119_000));
    expect(fetchMock).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(io).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).not.toHaveBeenCalled();

    await send('connect');
    fetchMock.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('remembers choices and replaces unusable stored values with the defaults', async () => {
    localStorage.setItem(
      'eso:settings:v1',
      JSON.stringify({ heatmapSortBy: 'time', pollingIntervalSec: 0, ruleConfidenceMin: 50 }),
    );
    await signIn();
    expect(scores()).toEqual([50, 20, 70, 95]);

    go('Settings');
    expect(screen.getByRole('radio', { name: '30 s' })).toBeChecked();
    expect(screen.getByLabelText('Minimum rule confidence')).toHaveValue('70');
  });
});
