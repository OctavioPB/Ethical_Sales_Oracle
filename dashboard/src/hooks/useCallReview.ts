import { useState } from 'react';

import type { ReviewSubmission, ReviewTask } from '@/types';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export type ReviewStatus = 'idle' | 'loading' | 'empty' | 'open' | 'submitting' | 'done';

interface UseCallReviewResult {
  task: ReviewTask | null;
  status: ReviewStatus;
  error: string | null;
  loadNext: () => Promise<void>;
  submit: (review: ReviewSubmission) => Promise<void>;
  /** Reopens the review just submitted. Submitting again stores a correction. */
  reopen: () => void;
}

export function useCallReview(token: string | null): UseCallReviewResult {
  const [task, setTask] = useState<ReviewTask | null>(null);
  const [status, setStatus] = useState<ReviewStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  async function loadNext() {
    setStatus('loading');
    setError(null);
    setTask(null);
    try {
      const res = await fetch(`${API_URL}/api/reviews/next`, {
        headers: { Authorization: `Bearer ${token ?? ''}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (res.status === 204) {
        setStatus('empty');
        return;
      }
      setTask((await res.json()) as ReviewTask);
      setStatus('open');
    } catch {
      setError('The next call could not be loaded. Please try again.');
      setStatus('idle');
    }
  }

  async function submit(review: ReviewSubmission) {
    if (!task) return;
    setStatus('submitting');
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/reviews/${encodeURIComponent(task.assignmentId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
        body: JSON.stringify(review),
      });
      if (res.status === 409) {
        setTask(null);
        setError(
          'This call was open for too long and went to another reviewer. Nothing was saved.',
        );
        setStatus('idle');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus('done');
    } catch {
      setError('The review could not be submitted. Please try again.');
      setStatus('open');
    }
  }

  return { task, status, error, loadNext, submit, reopen: () => setStatus('open') };
}
