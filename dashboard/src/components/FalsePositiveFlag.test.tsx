import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FalsePositiveFlag } from './FalsePositiveFlag';

import type { RiskEvent } from '@/types';

function event(ruleId: string, matchedPhrase: string, category = 'PROHIBITED_PROMISE'): RiskEvent {
  return {
    eventId: `${ruleId}-${matchedPhrase}`,
    ruleId,
    category,
    matchedPhrase,
    speaker: 'AGENT',
    confidence: 0.9,
    triggeredAt: '2026-05-20T09:30:00.000Z',
  };
}

const EVENTS = [
  event('PP-001', 'guaranteed return'),
  event('PP-001', 'guaranteed growth'),
  event('MD-002', '', 'MISSING_DISCLAIMER'),
];

const fetchMock = vi.fn();

async function openForm(riskEvents = EVENTS) {
  const user = userEvent.setup();
  render(<FalsePositiveFlag callId="call-1" riskEvents={riskEvents} token="tok" />);
  await user.click(screen.getByRole('button', { name: 'Flag as false positive' }));
  return user;
}

function submit(user: ReturnType<typeof userEvent.setup>) {
  return user.click(screen.getByRole('button', { name: 'Submit flag' }));
}

function sentBody(): unknown {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(init.body as string);
}

describe('FalsePositiveFlag', () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists each rule once, with all its matched phrases', async () => {
    await openForm();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3); // two rules + "not sure"
    expect(
      screen.getByRole('checkbox', { name: /PP-001.*guaranteed return.*guaranteed growth/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Missing disclaimer · MD-002' }),
    ).toBeInTheDocument();
  });

  it('sends the selected rules and the trimmed reason', async () => {
    const user = await openForm();
    await user.click(screen.getByRole('checkbox', { name: /PP-001/ }));
    await user.type(screen.getByLabelText(/Reason/), ' said appointment ');
    await submit(user);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/calls/call-1/false-positive',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer tok' }) as unknown,
      }),
    );
    expect(sentBody()).toEqual({ ruleIds: ['PP-001'], reason: 'said appointment' });
    expect(await screen.findByRole('status')).toHaveTextContent('Flag submitted');
  });

  it('requires a choice before submitting', async () => {
    const user = await openForm();
    await submit(user);
    expect(screen.getByRole('alert')).toHaveTextContent('Select the rule');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('"not sure" clears the selected rules and sends none', async () => {
    const user = await openForm();
    await user.click(screen.getByRole('checkbox', { name: /PP-001/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Not sure which rule' }));
    expect(screen.getByRole('checkbox', { name: /PP-001/ })).not.toBeChecked();
    await submit(user);
    expect(sentBody()).toEqual({});
  });

  it('allows flagging the overall score when no rule matched', async () => {
    const user = await openForm([]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await submit(user);
    expect(sentBody()).toEqual({});
  });

  it('keeps the selection after a failed request', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    const user = await openForm();
    await user.click(screen.getByRole('checkbox', { name: /PP-001/ }));
    await submit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be submitted');
    expect(screen.getByRole('checkbox', { name: /PP-001/ })).toBeChecked();
  });
});
