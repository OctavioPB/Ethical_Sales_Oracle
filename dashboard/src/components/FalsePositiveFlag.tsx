import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';

import { CATEGORY_LABELS } from './CallTranscript';
import { Eyebrow } from './Eyebrow';

import type { RiskEvent } from '@/types';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

interface FalsePositiveFlagProps {
  callId: string;
  riskEvents: RiskEvent[];
  token: string | null;
}

type Status = 'idle' | 'open' | 'submitting' | 'done';

interface RuleOption {
  ruleId: string;
  category: string;
  phrases: string[];
}

/** One option per rule: a rule can match several times in the same call. */
function toRuleOptions(events: RiskEvent[]): RuleOption[] {
  const options = new Map<string, RuleOption>();
  for (const { ruleId, category, matchedPhrase } of events) {
    const option = options.get(ruleId) ?? { ruleId, category, phrases: [] };
    if (matchedPhrase && !option.phrases.includes(matchedPhrase)) {
      option.phrases.push(matchedPhrase);
    }
    options.set(ruleId, option);
  }
  return [...options.values()];
}

const buttonStyle: CSSProperties = {
  borderRadius: 6,
  padding: '7px 16px',
  fontFamily: 'var(--fb)',
  fontSize: 9,
  fontWeight: 700,
  letterSpacing: '2px',
  textTransform: 'uppercase',
  cursor: 'pointer',
};

const secondaryButtonStyle: CSSProperties = {
  ...buttonStyle,
  background: 'none',
  border: '1px solid var(--primary-30)',
  color: 'var(--primary)',
};

const textStyle: CSSProperties = {
  fontFamily: 'var(--fb)',
  fontSize: 12,
  color: 'var(--dark)',
  lineHeight: 1.6,
};

const optionStyle: CSSProperties = {
  ...textStyle,
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  padding: '6px 0',
  cursor: 'pointer',
};

export function FalsePositiveFlag({ callId, riskEvents, token }: FalsePositiveFlagProps) {
  const [status, setStatus] = useState<Status>('idle');
  const [selected, setSelected] = useState<string[]>([]);
  const [isUnsure, setIsUnsure] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const isOpen = status === 'open' || status === 'submitting';
  const isSubmitting = status === 'submitting';
  const rules = toRuleOptions(riskEvents);

  // The button that opened the form is gone, so move keyboard focus into the form.
  useEffect(() => {
    if (isOpen) formRef.current?.focus();
  }, [isOpen]);

  function toggleRule(ruleId: string) {
    setError(null);
    setIsUnsure(false);
    setSelected((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId],
    );
  }

  function toggleUnsure() {
    setError(null);
    setSelected([]);
    setIsUnsure((prev) => !prev);
  }

  function cancel() {
    setStatus('idle');
    setSelected([]);
    setIsUnsure(false);
    setReason('');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token || isSubmitting) return;
    // Rule precision reporting depends on this, so leaving it out must be a deliberate choice.
    if (rules.length > 0 && selected.length === 0 && !isUnsure) {
      setError('Select the rule that was wrong, or choose “Not sure which rule”.');
      return;
    }

    setStatus('submitting');
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/calls/${encodeURIComponent(callId)}/false-positive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          reason: reason.trim() || undefined,
          ruleIds: selected.length > 0 ? selected : undefined,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus('done');
    } catch {
      setError('The flag could not be submitted. Please try again.');
      setStatus('open');
    }
  }

  return (
    <section
      aria-labelledby="false-positive-heading"
      style={{
        backgroundColor: 'var(--white)',
        borderRadius: 12,
        border: '1px solid var(--primary-10)',
        boxShadow: '0 1px 4px rgba(0,51,102,0.06)',
        padding: '24px 24px 20px',
        marginTop: 16,
      }}
    >
      <Eyebrow>Rule feedback</Eyebrow>
      <h3
        id="false-positive-heading"
        style={{
          fontFamily: 'var(--fd)',
          fontSize: 18,
          fontWeight: 300,
          color: 'var(--dark)',
          marginBottom: 12,
        }}
      >
        False <em style={{ fontStyle: 'italic' }}>positive</em>
      </h3>

      {status === 'done' && (
        <p role="status" style={{ ...textStyle, color: 'var(--risk-low-text)' }}>
          Flag submitted for rule review. The score of this call is unchanged.
        </p>
      )}

      {status === 'idle' && (
        <button type="button" onClick={() => setStatus('open')} style={secondaryButtonStyle}>
          Flag as false positive
        </button>
      )}

      {isOpen && (
        <form
          ref={formRef}
          tabIndex={-1}
          aria-labelledby="false-positive-heading"
          onSubmit={(e) => void handleSubmit(e)}
        >
          {rules.length > 0 ? (
            <fieldset disabled={isSubmitting} style={{ border: 'none', marginBottom: 12 }}>
              <legend style={{ ...textStyle, fontWeight: 600, marginBottom: 4 }}>
                Which rule was wrong?
              </legend>
              {rules.map(({ ruleId, category, phrases }) => (
                <label key={ruleId} style={optionStyle}>
                  <input
                    type="checkbox"
                    checked={selected.includes(ruleId)}
                    onChange={() => toggleRule(ruleId)}
                    style={{ marginTop: 3 }}
                  />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {CATEGORY_LABELS[category] ?? category} · {ruleId}
                    {phrases.length > 0 && (
                      <span style={{ display: 'block', fontSize: 11, color: 'var(--mid)' }}>
                        {phrases.map((phrase) => `“${phrase}”`).join(', ')}
                      </span>
                    )}
                  </span>
                </label>
              ))}
              <label style={{ ...optionStyle, borderTop: '1px solid var(--primary-10)' }}>
                <input
                  type="checkbox"
                  checked={isUnsure}
                  onChange={toggleUnsure}
                  style={{ marginTop: 3 }}
                />
                Not sure which rule
              </label>
            </fieldset>
          ) : (
            <p style={{ ...textStyle, marginBottom: 12 }}>
              No rule matched on this call, so the flag applies to the overall score.
            </p>
          )}

          <label htmlFor="false-positive-reason" style={{ ...textStyle, fontWeight: 600 }}>
            Reason (optional)
          </label>
          <textarea
            id="false-positive-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={isSubmitting}
            maxLength={1000}
            rows={3}
            style={{
              ...textStyle,
              width: '100%',
              borderRadius: 6,
              border: '1px solid var(--primary-30)',
              padding: '8px 10px',
              margin: '4px 0 10px',
              resize: 'vertical',
            }}
          />

          {error && (
            <p
              role="alert"
              style={{ ...textStyle, color: 'var(--risk-high-dot)', marginBottom: 8 }}
            >
              {error}
            </p>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                ...buttonStyle,
                backgroundColor: 'var(--primary)',
                border: 'none',
                color: 'var(--white)',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.6 : 1,
              }}
            >
              {isSubmitting ? 'Submitting…' : 'Submit flag'}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={isSubmitting}
              style={secondaryButtonStyle}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
