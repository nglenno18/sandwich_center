import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { fixture, visit } from '../domain/fixtures';
import { buildViews } from '../domain/logic';
import { Detail } from './Detail';

afterEach(cleanup);

const same = { sandwich_id: 'pb-wreck', overall: 5, price: 10, score_status: 'confirmed' as const, notes: 'Same as always' };
function withRepeats() {
  const data = structuredClone(fixture);
  data.visits = data.visits.filter((v) => v.sandwich_id !== 'pb-wreck').concat([
    visit({ ...same, visit_id: 'pb-1', date: '2023-01-01', overall: 4, notes: 'First try' }),
    visit({ ...same, visit_id: 'pb-2', date: '2024-02-01' }),
    visit({ ...same, visit_id: 'pb-3', date: '2024-03-01' }),
    visit({ ...same, visit_id: 'pb-4', date: '2024-04-01' }),
  ]);
  const views = buildViews(data);
  return { views, v: views.find((x) => x.sandwich.sandwich_id === 'pb-wreck')! };
}

test('back-to-back repeats show as one card with every date', () => {
  const { views, v } = withRepeats();
  render(<Detail v={v} all={views} canEdit={false} />);
  const cards = screen.getAllByTestId('visit');
  expect(cards).toHaveLength(2);
  expect(screen.getByTestId('visit-times').textContent).toBe('Had it 3 times');
  expect(cards[0].textContent).toContain('Visits 2–4');
  expect(screen.getByTestId('repeat-dates').querySelectorAll('li')).toHaveLength(3);
  expect(screen.queryByTestId('had-again')).toBeNull();
});

test('+1 today repeats the newest visit of the card', async () => {
  const { views, v } = withRepeats();
  const onHadAgain = vi.fn().mockResolvedValue(undefined);
  render(<Detail v={v} all={views} canEdit onHadAgain={onHadAgain} />);
  fireEvent.click(screen.getAllByTestId('had-again')[0]);
  await vi.waitFor(() => expect(onHadAgain).toHaveBeenCalledWith(expect.objectContaining({ visit_id: 'pb-4' })));
});
