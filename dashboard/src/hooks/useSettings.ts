import { useState, useCallback } from 'react';

// The API does not send alerts below this confidence (api/src/kafka/consumer.ts)
export const MIN_ALERT_CONFIDENCE = 70;

export interface AppSettings {
  heatmapSortBy: 'score' | 'time' | 'agent';
  showLowRisk: boolean;
  alertMinScore: number;
  ruleConfidenceMin: number;
  soundAlerts: boolean;
  pollingIntervalSec: 30 | 60 | 120;
}

export const SETTINGS_DEFAULTS: AppSettings = {
  heatmapSortBy: 'score',
  showLowRisk: true,
  alertMinScore: 0,
  ruleConfidenceMin: MIN_ALERT_CONFIDENCE,
  soundAlerts: false,
  pollingIntervalSec: 30,
};

const STORAGE_KEY = 'eso:settings:v1';

/** Stored values can be old or edited by hand, so anything unusable becomes the default. */
function sanitize(raw: unknown): AppSettings {
  const s = { ...SETTINGS_DEFAULTS, ...(raw as Partial<AppSettings>) };
  const d = SETTINGS_DEFAULTS;
  const inRange = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && v >= min && v <= max ? v : fallback;
  return {
    heatmapSortBy: ['score', 'time', 'agent'].includes(s.heatmapSortBy)
      ? s.heatmapSortBy
      : d.heatmapSortBy,
    showLowRisk: s.showLowRisk !== false,
    alertMinScore: inRange(s.alertMinScore, 0, 100, d.alertMinScore),
    ruleConfidenceMin: inRange(s.ruleConfidenceMin, MIN_ALERT_CONFIDENCE, 100, d.ruleConfidenceMin),
    soundAlerts: s.soundAlerts === true,
    pollingIntervalSec: [30, 60, 120].includes(s.pollingIntervalSec)
      ? s.pollingIntervalSec
      : d.pollingIntervalSec,
  };
}

function load(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SETTINGS_DEFAULTS;
    return sanitize(JSON.parse(raw));
  } catch {
    return SETTINGS_DEFAULTS;
  }
}

function persist(s: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // localStorage unavailable — settings are session-only
  }
}

export function useSettings(): {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => void;
  reset: () => void;
} {
  const [settings, setSettings] = useState<AppSettings>(load);

  const update = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persist(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    persist(SETTINGS_DEFAULTS);
    setSettings(SETTINGS_DEFAULTS);
  }, []);

  return { settings, update, reset };
}
