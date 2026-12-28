import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';

import { Eyebrow } from '@/components/Eyebrow';
import { primaryButtonStyle, ReviewForm, secondaryButtonStyle } from '@/components/ReviewForm';
import { useCallReview } from '@/hooks/useCallReview';
import type { ReviewTask } from '@/types';

const bodyStyle: CSSProperties = {
  fontFamily: 'var(--fb)',
  fontSize: 13,
  color: 'var(--mid)',
  lineHeight: 1.7,
};

const cardStyle: CSSProperties = {
  backgroundColor: 'var(--white)',
  borderRadius: 12,
  borderTop: '3px solid var(--gold)',
  boxShadow: '0 1px 4px rgba(0,51,102,0.08)',
  padding: 24,
};

const headingStyle: CSSProperties = {
  fontFamily: 'var(--fd)',
  fontSize: 22,
  fontWeight: 300,
  color: 'var(--dark)',
  marginBottom: 12,
};

function Transcript({ task }: { task: ReviewTask }) {
  return (
    <ol style={{ listStyle: 'none' }} aria-label="Transcript lines">
      {task.utterances.map(({ id, speaker, utterance }, index) => (
        <li
          key={id}
          style={{
            display: 'flex',
            gap: 12,
            padding: '8px 0',
            borderBottom: '1px solid var(--primary-10)',
            fontFamily: 'var(--fb)',
            fontSize: 13,
            lineHeight: 1.6,
          }}
        >
          <span style={{ color: 'var(--mid)', minWidth: 24, textAlign: 'right' }}>{index + 1}</span>
          <span
            style={{
              color: speaker === 'AGENT' ? 'var(--primary)' : 'var(--mid)',
              fontWeight: 600,
              minWidth: 68,
            }}
          >
            {speaker === 'AGENT' ? 'Agent' : 'Customer'}
          </span>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{utterance}</span>
        </li>
      ))}
    </ol>
  );
}

/** Compliance officers judge sampled calls here, without seeing ESO's own opinion (ADR-006). */
export function ReviewPage({ token }: { token: string | null }) {
  const { task, status, error, loadNext, submit, reopen } = useCallReview(token);
  const panelRef = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);
  const isReviewing = status === 'open' || status === 'submitting';

  // Each step replaces the button that was just used, so move keyboard focus to the new content
  const step = isReviewing ? 'review' : status;
  useEffect(() => {
    if (isFirstRender.current) isFirstRender.current = false;
    else panelRef.current?.focus();
  }, [step]);

  return (
    <main id="main-content" style={{ padding: '48px 24px', maxWidth: 1200, margin: '0 auto' }}>
      <Eyebrow>Quality control</Eyebrow>
      <h1 style={{ ...headingStyle, fontSize: 32, marginBottom: 4 }}>
        Call <em style={{ fontStyle: 'italic' }}>reviews</em>
      </h1>
      <p style={{ ...bodyStyle, maxWidth: 680, marginBottom: 24 }}>
        Your verdicts measure what ESO misses. Judge each call on its own: the system does not show
        you its score, and you should not look it up before you submit.
      </p>

      {task && (
        // Kept while the confirmation shows, so that a correction starts from the same answers
        <section
          ref={isReviewing ? panelRef : undefined}
          tabIndex={-1}
          hidden={!isReviewing}
          aria-labelledby="review-heading"
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
            <div style={{ ...cardStyle, flex: '3 1 420px', minWidth: 0 }}>
              <h2 id="review-heading" style={{ ...headingStyle, marginBottom: 0 }}>
                Call <em style={{ fontStyle: 'italic' }}>transcript</em>
              </h2>
              <p style={{ ...bodyStyle, fontSize: 11, overflowWrap: 'anywhere', marginBottom: 12 }}>
                {new Date(task.startedAt).toLocaleString()} · Reference {task.callId}
              </p>
              <Transcript task={task} />
            </div>
            <div style={{ ...cardStyle, flex: '2 1 300px', minWidth: 0 }}>
              <h2 style={headingStyle}>
                Your <em style={{ fontStyle: 'italic' }}>review</em>
              </h2>
              <ReviewForm
                key={task.assignmentId}
                task={task}
                isSubmitting={status === 'submitting'}
                error={error}
                onSubmit={(review) => void submit(review)}
              />
            </div>
          </div>
        </section>
      )}

      {!isReviewing && (
        <section
          ref={panelRef}
          tabIndex={-1}
          aria-label="Review status"
          style={{ ...cardStyle, maxWidth: 680 }}
        >
          {error && (
            <p role="alert" style={{ ...bodyStyle, color: 'var(--risk-high-text)' }}>
              {error}
            </p>
          )}
          <p role="status" style={{ ...bodyStyle, marginBottom: 16 }}>
            {status === 'idle' && 'Start when you are ready. A call stays with you for 4 hours.'}
            {status === 'loading' && 'Loading the next call…'}
            {status === 'empty' && 'No calls are waiting for review.'}
            {status === 'done' && 'Review saved. You can correct it until you start the next call.'}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => void loadNext()}
              disabled={status === 'loading'}
              style={primaryButtonStyle}
            >
              {status === 'empty' ? 'Check again' : 'Start next review'}
            </button>
            {status === 'done' && (
              <button type="button" onClick={reopen} style={secondaryButtonStyle}>
                Correct this review
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
