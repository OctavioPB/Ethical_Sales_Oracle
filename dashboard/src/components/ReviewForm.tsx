import { useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';

import { CATEGORY_LABELS } from './CallTranscript';

import type { ReviewSubmission, ReviewTask } from '@/types';

const VERDICTS: { value: ReviewSubmission['verdict']; label: string; hint: string }[] = [
  {
    value: 'VIOLATION',
    label: 'Violation',
    hint: 'The agent broke a rule or misled the customer.',
  },
  { value: 'CLEAN', label: 'Clean', hint: 'Nothing in the call needs action.' },
  { value: 'UNSURE', label: 'Unsure', hint: 'You cannot tell from what you have.' },
];

const SOURCES: { value: ReviewSubmission['source']; label: string }[] = [
  { value: 'TRANSCRIPT', label: 'Transcript only' },
  { value: 'RECORDING', label: 'I also listened to the recording' },
];

// Select value for "no rule covers this" and "no single line". Empty means not chosen yet.
const NONE = 'none';

interface FindingDraft {
  key: number;
  rule: string;
  line: string;
  note: string;
}

const textStyle: CSSProperties = {
  fontFamily: 'var(--fb)',
  fontSize: 12,
  color: 'var(--dark)',
  lineHeight: 1.6,
};

const fieldStyle: CSSProperties = {
  ...textStyle,
  display: 'block',
  width: '100%',
  borderRadius: 6,
  border: '1px solid var(--primary-30)',
  backgroundColor: 'var(--white)',
  padding: '7px 10px',
  margin: '2px 0 10px',
};

const fieldsetStyle: CSSProperties = { border: 'none', minWidth: 0, marginBottom: 16 };

const legendStyle: CSSProperties = { ...textStyle, fontWeight: 600, marginBottom: 4 };

export const primaryButtonStyle: CSSProperties = {
  backgroundColor: 'var(--primary)',
  border: 'none',
  borderRadius: 6,
  color: 'var(--white)',
  cursor: 'pointer',
  fontFamily: 'var(--fb)',
  fontSize: 9,
  fontWeight: 700,
  letterSpacing: '2px',
  padding: '9px 18px',
  textTransform: 'uppercase',
};

export const secondaryButtonStyle: CSSProperties = {
  ...primaryButtonStyle,
  background: 'none',
  border: '1px solid var(--primary-30)',
  color: 'var(--primary)',
};

interface ReviewFormProps {
  task: ReviewTask;
  isSubmitting: boolean;
  error: string | null;
  onSubmit: (review: ReviewSubmission) => void;
}

export function ReviewForm({ task, isSubmitting, error, onSubmit }: ReviewFormProps) {
  const [verdict, setVerdict] = useState<ReviewSubmission['verdict'] | null>(null);
  const [source, setSource] = useState<ReviewSubmission['source'] | null>(null);
  const [findings, setFindings] = useState<FindingDraft[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const nextKey = useRef(0);
  const addButton = useRef<HTMLButtonElement>(null);

  function addFinding() {
    const key = nextKey.current++;
    setFindings((prev) => [...prev, { key, rule: '', line: '', note: '' }]);
  }

  function changeFinding(key: number, change: Partial<FindingDraft>) {
    setProblem(null);
    setFindings((prev) => prev.map((f) => (f.key === key ? { ...f, ...change } : f)));
  }

  function removeFinding(key: number) {
    setFindings((prev) => prev.filter((f) => f.key !== key));
    addButton.current?.focus(); // the button that had focus is gone
  }

  function chooseVerdict(value: ReviewSubmission['verdict']) {
    setProblem(null);
    setVerdict(value);
    if (value === 'VIOLATION' && findings.length === 0) addFinding();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    const sent = verdict === 'CLEAN' ? [] : findings;
    if (!verdict) return setProblem('Choose a verdict.');
    if (verdict === 'VIOLATION' && sent.length === 0) {
      return setProblem('Add at least one finding that describes the violation.');
    }
    if (sent.some((f) => !f.rule || !f.line)) {
      return setProblem('Choose a rule and a transcript line for every finding.');
    }
    if (!source) return setProblem('Say what you based this review on.');

    setProblem(null);
    onSubmit({
      verdict,
      source,
      findings: sent.map((f) => ({
        ruleId: f.rule === NONE ? null : f.rule,
        utteranceId: f.line === NONE ? null : Number(f.line),
        note: f.note.trim(),
      })),
    });
  }

  const message = problem ?? error;

  return (
    <form onSubmit={handleSubmit} aria-label="Your review">
      <fieldset disabled={isSubmitting} style={fieldsetStyle}>
        <legend style={legendStyle}>Verdict</legend>
        {VERDICTS.map(({ value, label, hint }) => (
          <label key={value} style={{ ...textStyle, display: 'flex', gap: 8, padding: '4px 0' }}>
            <input
              type="radio"
              name="verdict"
              checked={verdict === value}
              onChange={() => chooseVerdict(value)}
              style={{ marginTop: 3 }}
            />
            <span>
              {label}
              <span style={{ display: 'block', fontSize: 11, color: 'var(--mid)' }}>{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {(verdict === 'VIOLATION' || verdict === 'UNSURE') && (
        <div style={{ marginBottom: 16 }}>
          {findings.map((finding, index) => (
            <fieldset
              key={finding.key}
              disabled={isSubmitting}
              style={{ ...fieldsetStyle, borderTop: '1px solid var(--primary-10)', paddingTop: 10 }}
            >
              <legend style={{ ...legendStyle, float: 'left', width: '100%' }}>
                Finding {index + 1}
              </legend>
              <label style={{ ...textStyle, clear: 'both', display: 'block' }}>
                Rule
                <select
                  value={finding.rule}
                  onChange={(e) => changeFinding(finding.key, { rule: e.target.value })}
                  style={fieldStyle}
                >
                  <option value="">Choose a rule</option>
                  <option value={NONE}>No rule covers this</option>
                  {task.rules.map(({ ruleId, category, description }) => (
                    <option key={ruleId} value={ruleId}>
                      {ruleId} · {CATEGORY_LABELS[category] ?? category} · {description}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ ...textStyle, display: 'block' }}>
                Transcript line
                <select
                  value={finding.line}
                  onChange={(e) => changeFinding(finding.key, { line: e.target.value })}
                  style={fieldStyle}
                >
                  <option value="">Choose a line</option>
                  <option value={NONE}>No single line (for example, a missing warning)</option>
                  {task.utterances.map(({ id, utterance }, lineIndex) => (
                    <option key={id} value={id}>
                      {lineIndex + 1} · {utterance}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ ...textStyle, display: 'block' }}>
                Note (optional, no personal data)
                <textarea
                  value={finding.note}
                  onChange={(e) => changeFinding(finding.key, { note: e.target.value })}
                  maxLength={500}
                  rows={2}
                  style={{ ...fieldStyle, resize: 'vertical' }}
                />
              </label>
              <button
                type="button"
                onClick={() => removeFinding(finding.key)}
                style={secondaryButtonStyle}
              >
                Remove finding {index + 1}
              </button>
            </fieldset>
          ))}
          <button
            ref={addButton}
            type="button"
            onClick={addFinding}
            disabled={isSubmitting || findings.length >= 20}
            style={secondaryButtonStyle}
          >
            Add finding
          </button>
        </div>
      )}

      <fieldset disabled={isSubmitting} style={fieldsetStyle}>
        <legend style={legendStyle}>Based on</legend>
        {SOURCES.map(({ value, label }) => (
          <label key={value} style={{ ...textStyle, display: 'flex', gap: 8, padding: '4px 0' }}>
            <input
              type="radio"
              name="source"
              checked={source === value}
              onChange={() => {
                setProblem(null);
                setSource(value);
              }}
              style={{ marginTop: 3 }}
            />
            {label}
          </label>
        ))}
      </fieldset>

      {message && (
        <p role="alert" style={{ ...textStyle, color: 'var(--risk-high-text)', marginBottom: 10 }}>
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        style={{ ...primaryButtonStyle, opacity: isSubmitting ? 0.6 : 1 }}
      >
        {isSubmitting ? 'Submitting…' : 'Submit review'}
      </button>
    </form>
  );
}
