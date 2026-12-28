import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReviewPage } from './ReviewPage';

const TASK = {
  assignmentId: 'a-1',
  callId: 'call-1',
  startedAt: '2026-05-20T09:30:00.000Z',
  utterances: [
    { id: 11, speaker: 'AGENT', utterance: 'It cannot fail', startedAt: '2026-05-20T09:30:00Z' },
    { id: 12, speaker: 'CUSTOMER', utterance: 'Good', startedAt: '2026-05-20T09:30:05Z' },
  ],
  rules: [{ ruleId: 'PP-001', category: 'PROHIBITED_PROMISE', description: 'Guaranteed return' }],
};

const fetchMock = vi.fn();
const ok = (status: number, body?: unknown) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
});

/** The review most recently sent to the API. */
function sentReview(): unknown {
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
  expect(url).toBe('/api/reviews/a-1');
  return JSON.parse(init.body as string);
}

async function openReview() {
  const user = userEvent.setup();
  render(<ReviewPage token="tok" />);
  await user.click(screen.getByRole('button', { name: 'Start next review' }));
  await screen.findByText('It cannot fail');
  return user;
}

describe('ReviewPage', () => {
  beforeEach(() => {
    fetchMock
      .mockReset()
      .mockResolvedValueOnce(ok(200, TASK))
      .mockResolvedValue(ok(201, { reviewId: 1 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('claims no call until the reviewer starts', () => {
    render(<ReviewPage token="tok" />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can be completed with the keyboard alone', async () => {
    const user = userEvent.setup();
    render(<ReviewPage token="tok" />);
    await user.tab();
    await user.keyboard('{Enter}');
    await screen.findByText('It cannot fail');

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Call transcript' })).toHaveFocus(),
    );
    await user.tab();
    await user.keyboard(' '); // Violation
    const reach = async (name: string | RegExp, role: string) => {
      const target = screen.getByRole(role, { name });
      for (let i = 0; i < 12 && document.activeElement !== target; i++) await user.tab();
      expect(target).toHaveFocus();
      return target;
    };
    await user.selectOptions(await reach('Rule', 'combobox'), 'PP-001');
    await user.selectOptions(await reach('Transcript line', 'combobox'), '11');
    await reach(/^Note/, 'textbox');
    await user.keyboard('Promise');
    await reach('Transcript only', 'radio');
    await user.keyboard(' ');
    await reach('Submit review', 'button');
    await user.keyboard('{Enter}');

    expect(await screen.findByText(/Review saved/)).toBeInTheDocument();
    expect(sentReview()).toEqual({
      verdict: 'VIOLATION',
      source: 'TRANSCRIPT',
      findings: [{ ruleId: 'PP-001', utteranceId: 11, note: 'Promise' }],
    });
    expect(screen.getByRole('region', { name: 'Review status' })).toHaveFocus();
  });

  it('sends "no rule" and "no line" as deliberate answers', async () => {
    const user = await openReview();
    await user.click(screen.getByRole('radio', { name: /^Violation/ }));
    await user.click(screen.getByRole('radio', { name: /recording/ }));
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a rule and a transcript line');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Rule' }), 'No rule covers this');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Transcript line' }), 'none');
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    await screen.findByText(/Review saved/);
    expect(sentReview()).toEqual({
      verdict: 'VIOLATION',
      source: 'RECORDING',
      findings: [{ ruleId: null, utteranceId: null, note: '' }],
    });
  });

  it.each([
    [[], 'Choose a verdict'],
    [[/^Clean/], 'Say what you based this review on'],
  ])('asks for what is missing after choosing %s', async (choices, message) => {
    const user = await openReview();
    for (const name of choices) await user.click(screen.getByRole('radio', { name }));
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops the findings when the verdict becomes clean, and keeps answers for a correction', async () => {
    const user = await openReview();
    await user.click(screen.getByRole('radio', { name: /^Violation/ }));
    await user.click(screen.getByRole('radio', { name: /^Clean/ }));
    await user.click(screen.getByRole('radio', { name: 'Transcript only' }));
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    await user.click(await screen.findByRole('button', { name: 'Correct this review' }));

    expect(screen.getByRole('radio', { name: /^Clean/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /^Unsure/ }));
    await user.click(screen.getByRole('button', { name: 'Remove finding 1' }));
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    await screen.findByText(/Review saved/);
    expect(sentReview()).toEqual({ verdict: 'UNSURE', source: 'TRANSCRIPT', findings: [] });
  });

  it.each([
    [500, 'could not be submitted', 'Submit review'],
    [409, 'went to another reviewer', 'Start next review'],
  ])('explains a %i when submitting', async (status, message, button) => {
    const user = await openReview();
    fetchMock.mockReset().mockResolvedValue(ok(status));
    await user.click(screen.getByRole('radio', { name: /^Clean/ }));
    await user.click(screen.getByRole('radio', { name: 'Transcript only' }));
    await user.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: button })).toBeInTheDocument();
  });

  it('says when nothing is waiting', async () => {
    fetchMock.mockReset().mockResolvedValue(ok(204));
    const user = userEvent.setup();
    render(<ReviewPage token="tok" />);
    await user.click(screen.getByRole('button', { name: 'Start next review' }));
    const status = await screen.findByRole('region', { name: 'Review status' });
    expect(await within(status).findByText('No calls are waiting for review.')).toBeVisible();
  });
});
