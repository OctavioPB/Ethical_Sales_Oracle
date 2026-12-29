import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { InfoPage } from './InfoPage';

const RULE_FILES = import.meta.glob<string>('../../../services/nlp-engine/rules/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
});

it('states the number of rules in the rule files', async () => {
  const count = Object.entries(RULE_FILES)
    .filter(([path]) => !path.endsWith('schema.yaml'))
    .flatMap(([, text]) => text.match(/^\s*- rule_id:/gm) ?? []).length;
  expect(count).toBeGreaterThan(0);

  const { container } = render(<InfoPage />);
  expect(container).toHaveTextContent(`${count} rules in English and Spanish`);
  await userEvent.click(screen.getByRole('tab', { name: 'Engineering View' }));
  expect(container).toHaveTextContent(`${count} rules in YAML files`);
});

it('says that calls are scored after they end', () => {
  const { container } = render(<InfoPage />);
  expect(container).toHaveTextContent('Calls are scored after they end');
  expect(container).not.toHaveTextContent(/real.time/i);
});
