import { useEffect, useRef } from 'react';

import type { RiskAlert } from '@/types';

// One call can raise several alerts at once; they should sound like one
const MIN_GAP_MS = 2_000;

let context: AudioContext | null = null;
let lastPlayed = -Infinity;

/** Plays a short two-note chime. Silent if the browser still blocks sound. */
export async function playChime(): Promise<void> {
  const now = Date.now();
  if (now - lastPlayed < MIN_GAP_MS) return;
  lastPlayed = now;
  try {
    context ??= new AudioContext();
    // Browsers suspend audio until the user has clicked somewhere on the page
    if (context.state === 'suspended') await context.resume();
    [660, 880].forEach((frequency, i) => {
      const start = context!.currentTime + i * 0.15;
      const tone = context!.createOscillator();
      const volume = context!.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.15, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      tone.connect(volume).connect(context!.destination);
      tone.start(start);
      tone.stop(start + 0.3);
    });
  } catch {
    // No audio device or no permission: the alert is still in the feed
  }
}

/**
 * Chimes when an alert that the feed shows arrives, whatever page is open.
 * Takes all alerts, so changing the filter never chimes for one that arrived earlier.
 */
export function useAlertSound(
  alerts: RiskAlert[],
  isShown: (alert: RiskAlert) => boolean,
  enabled: boolean,
): void {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = alerts.filter((a) => !seen.current.has(a.eventId));
    fresh.forEach((a) => seen.current.add(a.eventId));
    if (enabled && fresh.some(isShown)) void playChime();
  }, [alerts, isShown, enabled]);
}
