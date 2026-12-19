import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { fixture } from '../domain/fixtures';
import { parsePrice, VisitForm, type Writer } from './VisitForm';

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
