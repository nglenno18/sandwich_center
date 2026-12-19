import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { fixture, visit } from '../domain/fixtures';
import { buildViews } from '../domain/logic';
import { Detail } from './Detail';
import { todayLocal } from './VisitForm';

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

test('+1 asks for the date (today to start) and repeats the newest visit of the card on it', async () => {
  const { views, v } = withRepeats();
  const onHadAgain = vi.fn().mockResolvedValue(undefined);
  render(<Detail v={v} all={views} canEdit onHadAgain={onHadAgain} />);
  fireEvent.click(screen.getAllByTestId('had-again')[0]);
  const date = screen.getByLabelText('Date had again') as HTMLInputElement;
  expect(date.value).toBe(todayLocal());
  fireEvent.input(date, { target: { value: '2024-12-01' } });
  fireEvent.submit(screen.getByTestId('again-form'));
  await vi.waitFor(() => expect(onHadAgain).toHaveBeenCalledWith(expect.objectContaining({ visit_id: 'pb-4' }), '2024-12-01'));
  await vi.waitFor(() => expect(screen.queryByTestId('again-form')).toBeNull());
});

test('every visit is listed, newest first, even when they differ', () => {
  const { views, v } = withRepeats();
  render(<Detail v={v} all={views} canEdit />);
  const rows = screen.getByTestId('visit-timeline').querySelectorAll('li');
  expect(rows).toHaveLength(4);
  expect(rows[0].textContent).toContain('Apr 1, 2024');
  expect(rows[3].textContent).toContain('First try');
  expect(rows[3].querySelector('a')?.getAttribute('href')).toBe('#/edit/pb-1');
});

test('no "every time" list when each visit already has its own card', () => {
  const data = structuredClone(fixture);
  data.visits.push({ ...data.visits.find((x) => x.visit_id === 'jp-club-2')!, visit_id: 'jp-club-3', date: '2024-06-01', overall: 9, notes: 'Better bacon' });
  const views = buildViews(data);
  render(<Detail v={views.find((x) => x.sandwich.sandwich_id === 'jp-club')!} all={views} canEdit />);
  expect(screen.getAllByTestId('visit')).toHaveLength(3);
  expect(screen.queryByTestId('visit-timeline')).toBeNull();
});

test('a build-your-own shows a "Built my own" tag', () => {
  const data = structuredClone(fixture);
  data.sandwiches.find((s) => s.sandwich_id === 'rs-turkey')!.custom = true;
  const views = buildViews(data);
  render(<Detail v={views.find((x) => x.sandwich.sandwich_id === 'rs-turkey')!} all={views} canEdit={false} />);
  expect(screen.getByTestId('custom-tag').textContent).toBe('Built my own');
  cleanup();
  const plain = buildViews(fixture);
  render(<Detail v={plain.find((x) => x.sandwich.sandwich_id === 'rs-turkey')!} all={plain} canEdit={false} />);
  expect(screen.queryByTestId('custom-tag')).toBeNull();
});

test('a sandwich had more than once shows its average under the score, on one line when the rank is shown', () => {
  const { views, v } = withRepeats();
  render(<Detail v={v} all={views} canEdit={false} />);
  expect(screen.getByTestId('score-average').textContent).toBe('4.8avg of 4');
  cleanup();
  render(<Detail v={v} all={views} canEdit={false} ranks={new Map([['x', 1], ['pb-wreck', 2]])} />);
  expect(screen.getByTestId('detail-rank').textContent).toBe('#2of 2');
  expect(screen.getByTestId('score-average').textContent).toBe('Avg 4.8 · 4 visits');
});

test('a rank outside the top 25 is hidden, and the average still shows', () => {
  const { views, v } = withRepeats();
  const ranks = new Map(Array.from({ length: 40 }, (_, i) => [i === 29 ? 'pb-wreck' : `s${i}`, i + 1]));
  render(<Detail v={v} all={views} canEdit={false} ranks={ranks} />);
  expect(screen.queryByTestId('detail-rank')).toBeNull();
  expect(screen.getByTestId('score-average').textContent).toBe('4.8avg of 4');
});

test('a sandwich had once shows no average', () => {
  const views = buildViews(fixture);
  render(<Detail v={views.find((x) => x.sandwich.sandwich_id === 'rs-turkey')!} all={views} canEdit={false} />);
  expect(screen.queryByTestId('score-average')).toBeNull();
});
