import { describe, expect, it } from 'vitest';
import { FakeTable, fakeTables } from './fakes';
import { addListValues, ensureHeaders, readDataset, upsert } from './store';
import { TABS } from './schema';
import { handleGet } from './api';

describe('ensureHeaders', () => {
  it('creates headers on an empty tab', () => {
    const t = new FakeTable();
    expect(ensureHeaders(t, 'Shops')).toEqual([...TABS.Shops]);
    expect(t.values[0]).toEqual([...TABS.Shops]);
  });
  it('keeps extra columns and existing order, appends missing ones', () => {
    const t = new FakeTable([['name', 'my_col', 'shop_id'], ['A', 'x', 'a']]);
    const h = ensureHeaders(t, 'Shops');
    expect(h.slice(0, 3)).toEqual(['name', 'my_col', 'shop_id']);
    expect(h).toContain('lat');
    expect(t.values[1].slice(0, 3)).toEqual(['A', 'x', 'a']);
  });
});

describe('upsert (R36)', () => {
  it('inserts then updates by id without duplicates', () => {
    const t = new FakeTable();
    expect(upsert(t, 'Shops', [{ shop_id: 'a', name: 'A' }, { shop_id: 'b', name: 'B' }])).toEqual({ inserted: 2, updated: 0 });
    expect(upsert(t, 'Shops', [{ shop_id: 'a', name: 'A2' }, { shop_id: 'b', name: 'B' }])).toEqual({ inserted: 0, updated: 2 });
    expect(t.values).toHaveLength(3);
    expect(t.values[1][1]).toBe('A2');
  });
  it('leaves columns not in the record untouched (Nolan edits survive)', () => {
    const t = new FakeTable();
    upsert(t, 'Shops', [{ shop_id: 'a', name: 'A', wishlist_note: 'hand edit' }]);
    upsert(t, 'Shops', [{ shop_id: 'a', name: 'A again' }]);
    const note = t.values[0].indexOf('wishlist_note');
    expect(t.values[1][note]).toBe('hand edit');
  });
  it('rejects records without an id', () => {
    expect(() => upsert(new FakeTable(), 'Visits', [{ notes: 'x' }])).toThrow(/visit_id/);
  });
});

describe('addListValues (R12)', () => {
  it('adds only new values, case-insensitive', () => {
    const t = new FakeTable([['bread', 'meat'], ['Baguette', 'Turkey'], ['', 'Ham']]);
    expect(addListValues(t, 'bread', ['baguette', 'Rye'])).toEqual(['Rye']);
    expect(t.values[2][0]).toBe('Rye');
    expect(addListValues(t, 'meat', ['Pastrami'])).toEqual(['Pastrami']);
    expect(t.values[3]).toEqual(['', 'Pastrami']);
  });
});

describe('readDataset / handleGet (R1, R4)', () => {
  it('round-trips records written with upsert', () => {
    const t = fakeTables();
    upsert(t.Shops, 'Shops', [{ shop_id: 'rs', name: 'Red Star', status: 'visited', lat: 41.9, lng: -87.6, chain: 'local', location_confirmed: false }]);
    upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: 'rs-it', shop_id: 'rs', name: 'Italian', homemade: false, compare_to: ['x', 'y'] }]);
    upsert(t.Visits, 'Visits', [
      { visit_id: 'rs-it-1', sandwich_id: 'rs-it', date: '2024-05-01', overall: 9, price: '$12.50', score_status: 'draft' },
      { visit_id: 'rs-it-2', sandwich_id: 'rs-it', date: '', overall: '' },
    ]);
    t.Lists.write([['bread', 'meat'], ['Baguette', 'Turkey']]);
    const res = handleGet({}, t);
    expect(res.ok).toBe(true);
    const d = readDataset(t);
    expect(d.shops[0]).toMatchObject({ name: 'Red Star', lat: 41.9, location_confirmed: false, chain: 'local' });
    expect(d.sandwiches[0].compare_to).toEqual(['x', 'y']);
    expect(d.visits[0]).toMatchObject({ date: '2024-05-01', date_quality: 'exact', overall: 9, price: 12.5, score_status: 'draft' });
    expect(d.visits[1]).toMatchObject({ date: null, date_quality: 'unknown', overall: null });
    expect(d.lists).toEqual({ bread: ['Baguette'], meat: ['Turkey'] });
  });
  it('handles Sheets Date cells and TRUE/FALSE booleans from hand edits', () => {
    const t = fakeTables();
    t.Visits.write([['visit_id', 'sandwich_id', 'date'], ['v', 's', new Date(2025, 0, 9)]]);
    t.Sandwiches.write([['sandwich_id', 'homemade'], ['s', 'TRUE']]);
    const d = readDataset(t);
    expect(d.visits[0].date).toBe('2025-01-09');
    expect(d.sandwiches[0].homemade).toBe(true);
  });
  it('unknown action is an error', () => {
    expect(handleGet({ action: 'nope' }, fakeTables()).ok).toBe(false);
  });
});
