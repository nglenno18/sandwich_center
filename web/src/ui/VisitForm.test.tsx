import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { fixture } from '../domain/fixtures';
import { parsePrice, todayLocal, VisitForm, type Writer } from './VisitForm';

afterEach(cleanup);

test('parsePrice reads partial and formatted amounts', () => {
  expect(parsePrice('')).toBeNull();
  expect(parsePrice('.')).toBeNull();
  expect(parsePrice('13.')).toBe(13);
  expect(parsePrice('13.5')).toBe(13.5);
  expect(parsePrice('.75')).toBe(0.75);
  expect(parsePrice('$12,50')).toBe(12.5);
});

test('the price field keeps a typed decimal point', () => {
  const writer: Writer = { saveVisit: vi.fn(), uploadPhoto: vi.fn(), geocode: vi.fn() };
  render(<VisitForm data={fixture} writer={writer} onSaved={() => {}} />);
  const price = screen.getByLabelText('Price') as HTMLInputElement;
  expect(price.getAttribute('inputmode')).toBe('decimal');
  fireEvent.input(price, { target: { value: '13.' } });
  expect(price.value).toBe('13.');
  fireEvent.input(price, { target: { value: '13.5' } });
  expect(price.value).toBe('13.5');
});

test('changes and notes are edited one line at a time and saved as lines', async () => {
  const saveVisit = vi.fn().mockResolvedValue({ ok: true, shop_id: 'jp', sandwich_id: 'jp-club', visit_id: 'jp-club-2' });
  const writer: Writer = { saveVisit, uploadPhoto: vi.fn(), geocode: vi.fn() };
  const data = structuredClone(fixture);
  Object.assign(data.visits.find((v) => v.visit_id === 'jp-club-2')!, { mods: 'No mayo\nAdd giardiniera', notes: 'Crusty' });
  render(<VisitForm data={data} writer={writer} onSaved={() => {}} visitId="jp-club-2" />);
  expect((screen.getByLabelText('Change 1') as HTMLInputElement).value).toBe('No mayo');
  fireEvent.click(screen.getByLabelText('Remove change 1'));
  const addNote = screen.getByLabelText('Add a note') as HTMLInputElement;
  fireEvent.input(addNote, { target: { value: 'Toasty' } });
  fireEvent.keyDown(addNote, { key: 'Enter' });
  expect((screen.getByLabelText('Note 2') as HTMLInputElement).value).toBe('Toasty');
  fireEvent.input(addNote, { target: { value: 'Typed but not added' } });
  fireEvent.submit(screen.getByTestId('visit-form'));
  await vi.waitFor(() => expect(saveVisit).toHaveBeenCalled());
  expect(saveVisit.mock.calls[0][0].visit).toMatchObject({ mods: 'Add giardiniera', notes: 'Crusty\nToasty\nTyped but not added' });
});

test('editing a visit shows its shop name, read-only, at the top', () => {
  const writer: Writer = { saveVisit: vi.fn(), uploadPhoto: vi.fn(), geocode: vi.fn() };
  render(<VisitForm data={fixture} writer={writer} onSaved={() => {}} visitId="jp-club-2" />);
  const shop = screen.getByTestId('edit-shop');
  expect(shop.textContent).toContain("J.P. Graham's");
  expect(shop.querySelector('input, select')).toBeNull();
});

test('the add box shows an Enter key on phone keyboards, and leaving it adds what was typed', () => {
  const writer: Writer = { saveVisit: vi.fn(), uploadPhoto: vi.fn(), geocode: vi.fn() };
  render(<VisitForm data={fixture} writer={writer} onSaved={() => {}} visitId="jp-club-2" />);
  const addChange = screen.getByLabelText('Add a change') as HTMLInputElement;
  expect(addChange.getAttribute('enterkeyhint')).toBe('enter');
  fireEvent.input(addChange, { target: { value: 'Extra hot giardiniera' } });
  fireEvent.blur(addChange);
  expect((screen.getByLabelText('Change 1') as HTMLInputElement).value).toBe('Extra hot giardiniera');
  expect(addChange.value).toBe('');
});

test('copying a visit saves a new visit for the same sandwich, with today\'s date and the copied details', async () => {
  const saveVisit = vi.fn().mockResolvedValue({ ok: true, shop_id: 'jp', sandwich_id: 'jp-club', visit_id: 'jp-club-3' });
  const writer: Writer = { saveVisit, uploadPhoto: vi.fn(), geocode: vi.fn() };
  const data = structuredClone(fixture);
  Object.assign(data.visits.find((v) => v.visit_id === 'jp-club-2')!, { mods: 'No mayo', notes: 'Crusty', price: 13.5, photo_id: 'old-photo' });
  render(<VisitForm data={data} writer={writer} onSaved={() => {}} copyFrom="jp-club-2" />);
  expect(screen.getByText('Copy visit')).toBeTruthy();
  expect(screen.getByTestId('edit-shop').textContent).toContain("J.P. Graham's");
  const date = screen.getByLabelText('Date') as HTMLInputElement;
  expect(date.value).toBe(todayLocal());
  fireEvent.input(date, { target: { value: '2025-03-02' } });
  fireEvent.submit(screen.getByTestId('visit-form'));
  await vi.waitFor(() => expect(saveVisit).toHaveBeenCalled());
  const sent = saveVisit.mock.calls[0][0];
  expect(sent.shop_id).toBe('jp');
  expect(sent.sandwich.sandwich_id).toBe('jp-club');
  expect(sent.visit.visit_id).toBeUndefined();
  expect(sent.visit.photo_id).toBeUndefined();
  expect(sent.visit).toMatchObject({ date: '2025-03-02', overall: 8, bread_score: 5, price: 13.5, mods: 'No mayo', notes: 'Crusty' });
});

test('Edit visit lists every time the sandwich was had, marking the one being edited', () => {
  const writer: Writer = { saveVisit: vi.fn(), uploadPhoto: vi.fn(), geocode: vi.fn() };
  render(<VisitForm data={fixture} writer={writer} onSaved={() => {}} visitId="jp-club-1" />);
  const rows = screen.getByTestId('visit-timeline').querySelectorAll('li');
  expect(rows).toHaveLength(2);
  expect(rows[1].className).toContain('timeline-current');
  expect(rows[1].textContent).toContain('Editing now');
  expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('#/edit/jp-club-2');
});
