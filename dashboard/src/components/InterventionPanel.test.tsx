import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { InterventionPanel } from './InterventionPanel';

// ESO is not connected to the phone system. A supervisor who believes that a call was
// paused would not act, so the panel must say what does not happen.
it.each([
  ['Log agent alert', 'The agent is not notified'],
  ['Log pause request', 'The call is not paused'],
])('%s says that it only writes to the log', async (button, warning) => {
  render(
    <InterventionPanel
      callId="call-1"
      interventions={[]}
      isSupervisor
      token="tok"
      onIntervention={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: button }));
  expect(screen.getByRole('alertdialog')).toHaveTextContent(warning);
});
