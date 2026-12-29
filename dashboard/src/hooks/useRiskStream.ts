/**
 * useRiskStream — manages the live risk event WebSocket connection.
 *
 * Primary path: Socket.io connection to /risk namespace, authenticated via
 * bearer token passed in socket handshake auth.
 *
 * Degraded path: when the socket disconnects, polling takes over and fetches the
 * current call list via GET /api/calls. Alerts only arrive over the socket.
 *
 * Callers receive:
 *   { calls, alerts, isConnected, isPolling, lastUpdated }
 */

import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

import type { CallScore, RiskAlert, RiskStreamState } from '@/types';

const WS_URL = import.meta.env.VITE_WS_URL as string | undefined;
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
const MAX_ALERTS = 100;

function upsertCall(calls: CallScore[], incoming: CallScore): CallScore[] {
  const idx = calls.findIndex((c) => c.callId === incoming.callId);
  if (idx === -1) return [incoming, ...calls];
  const updated = [...calls];
  updated[idx] = incoming;
  return updated;
}

function addAlert(alerts: RiskAlert[], incoming: RiskAlert): RiskAlert[] {
  if (alerts.some((a) => a.eventId === incoming.eventId)) return alerts;
  return [incoming, ...alerts].slice(0, MAX_ALERTS);
}

async function fetchActiveCalls(token: string): Promise<CallScore[]> {
  const base = API_URL ?? '';
  const res = await fetch(`${base}/api/calls`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`GET /api/calls failed: ${res.status}`);
  const body = (await res.json()) as { data: CallScore[] };
  return body.data;
}

export function useRiskStream(token: string | null, pollingIntervalSec: number): RiskStreamState {
  const [calls, setCalls] = useState<CallScore[]>([]);
  const [alerts, setAlerts] = useState<RiskAlert[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Restarts with the new interval if the setting changes while polling
  useEffect(() => {
    if (!token || !isPolling) return;
    let stopped = false;
    const run = async () => {
      try {
        const data = await fetchActiveCalls(token);
        if (stopped) return;
        setCalls(data);
        setLastUpdated(new Date());
      } catch {
        // Swallow — polling continues; the UI shows stale data with a warning
      }
    };
    void run();
    const timer = setInterval(() => void run(), pollingIntervalSec * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [token, isPolling, pollingIntervalSec]);

  useEffect(() => {
    if (!token) return;

    const socket = io(WS_URL ?? '', {
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 2_000,
    });

    socket.on('connect', () => {
      setIsConnected(true);
      setIsPolling(false);
      // Fetch the current snapshot so pre-seeded / in-flight calls are visible
      // immediately without waiting for the next callScore event.
      fetchActiveCalls(token)
        .then((data) => {
          setCalls(data);
          setLastUpdated(new Date());
        })
        .catch(() => {
          /* non-fatal; socket events will keep state fresh */
        });
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
      setIsPolling(true);
    });

    socket.on('connect_error', () => {
      setIsConnected(false);
      setIsPolling(true);
    });

    socket.on('callScore', (score: CallScore) => {
      setCalls((prev) => upsertCall(prev, score));
      setLastUpdated(new Date());
    });

    socket.on('riskAlert', (alert: RiskAlert) => {
      setAlerts((prev) => addAlert(prev, alert));
      setLastUpdated(new Date());
    });

    return () => {
      socket.disconnect();
      setIsPolling(false);
    };
  }, [token]);

  return { calls, alerts, isConnected, isPolling, lastUpdated };
}
