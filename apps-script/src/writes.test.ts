import { rowsToObjects } from './rows';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeTables } from './fakes';
import { readDataset, upsert } from './store';
import { editableFields, sandwichEditPayload } from '../../web/src/domain/edit';
import { InputError, recordHistory, saveRanking, saveScores, saveShop, saveVisit, uniqueId } from './writes';

let t: ReturnType<typeof fakeTables>;
beforeEach(() => {
  t = fakeTables();
  upsert(t.Shops, 'Shops', [
    { shop_id: 'red-star', name: 'Red Star', status: 'visited', chain: 'local', location_confirmed: true },
    { shop_id: 'bari', name: 'Bari Foods', status: 'wishlist', chain: 'local', wishlist_note: 'sub' },
  ]);
  upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: 'red-star-italian', shop_id: 'red-star', name: 'Italian', bread: 'Baguette' }]);
  upsert(t.Visits, 'Visits', [{ visit_id: 'red-star-italian-1', sandwich_id: 'red-star-italian', overall: 7, score_status: 'draft', notes: 'old' }]);
  t.Lists.write([['bread', 'meat'], ['Baguette', 'Turkey']]);
});

describe('uniqueId', () => {
  it('slugs and avoids collisions', () => {
    expect(uniqueId("Nonna's & Co", new Set())).toBe('nonnas-and-co');
    expect(uniqueId('A', new Set(['a', 'a-2']))).toBe('a-3');
  });
});

describe('saveVisit (R26, R28)', () => {
  it('moves or clears a visit photo without touching anything else', () => {
    upsert(t.Visits, 'Visits', [{ visit_id: 'red-star-italian-1', photo_id: 'wrong' }]);
    saveVisit(t, { sandwich: { sandwich_id: 'red-star-italian' }, visit: { visit_id: 'red-star-italian-1', photo_id: '' } });
    expect(readDataset(t).visits[0]).toMatchObject({ photo_id: '', overall: 7, notes: 'old' });
    saveVisit(t, { sandwich: { sandwich_id: 'red-star-italian' }, visit: { visit_id: 'red-star-italian-1', photo_id: 'right' } });
    expect(readDataset(t).visits[0].photo_id).toBe('right');
    expect(readDataset(t).sandwiches[0].shop_id).toBe('red-star');
  });

  it('edits sandwich details through an existing visit, leaving the visit alone', () => {
    const before = readDataset(t);
    const s = before.sandwiches[0];
    saveVisit(t, sandwichEditPayload(s.sandwich_id, 'red-star-italian-1', { ...editableFields(s), name: 'Italian Sub', shop_id: 'bari', description: 'Mortadella' }));
    const d = readDataset(t);
    expect(d.sandwiches).toHaveLength(1);
    expect(d.sandwiches[0]).toMatchObject({ sandwich_id: 'red-star-italian', shop_id: 'bari', name: 'Italian Sub', description: 'Mortadella' });
    expect(d.visits).toEqual(before.visits);
    expect(d.shops.find((x) => x.shop_id === 'bari')?.status).toBe('visited');

    saveVisit(t, sandwichEditPayload(s.sandwich_id, 'red-star-italian-1', { ...editableFields(d.sandwiches[0]), homemade: true }));
    expect(readDataset(t).sandwiches[0]).toMatchObject({ shop_id: '', homemade: true });
  });

  it('logs a new sandwich at an existing shop', () => {
    const r = saveVisit(t, {
      shop_id: 'red-star',
      sandwich: { name: 'Turkey', shape: 'Sub / roll', prep: 'Cold', bread: 'Ciabatta', meat: 'Turkey' },
      visit: { date: '2026-12-15', overall: 8, bread_score: 4, price: 12.5, notes: 'nice' },
    });
    expect(r).toEqual({ shop_id: 'red-star', sandwich_id: 'red-star-turkey', visit_id: 'red-star-turkey-1' });
    const d = readDataset(t);
    expect(d.visits.find((v) => v.visit_id === r.visit_id)).toMatchObject({ date: '2026-12-15', date_quality: 'exact', overall: 8, price: 12.5, score_status: 'confirmed' });
    expect(d.lists.bread).toContain('Ciabatta'); // new value added (R12)
  });

  it('adds a second visit to an existing sandwich', () => {
    const r = saveVisit(t, { shop_id: 'red-star', sandwich: { sandwich_id: 'red-star-italian' }, visit: { date: '2026-12-01', overall: 9 } });
    expect(r.visit_id).toBe('red-star-italian-2');
    expect(readDataset(t).sandwiches.find((s) => s.sandwich_id === 'red-star-italian')!.bread).toBe('Baguette');
  });

  it('edits a visit without blanking other fields, and can confirm a draft', () => {
    saveVisit(t, { shop_id: 'red-star', sandwich: { sandwich_id: 'red-star-italian' }, visit: { visit_id: 'red-star-italian-1', overall: 8, score_status: 'confirmed' } });
    const v = readDataset(t).visits[0];
    expect(v).toMatchObject({ overall: 8, score_status: 'confirmed', notes: 'old' });
  });

  it('creates a new shop on the fly', () => {
    const r = saveVisit(t, {
      new_shop: { name: 'New Deli', address: '1 Main St', lat: 41.9, lng: -87.7, geography: 'Loop' },
      sandwich: { name: 'Club' }, visit: { date: '2026-12-15', overall: 6 },
    });
    expect(r.shop_id).toBe('new-deli-loop');
    expect(readDataset(t).shops.find((s) => s.shop_id === r.shop_id)).toMatchObject({ status: 'visited', lat: 41.9, location_confirmed: true });
  });

  it('logging at a wishlist shop marks it visited (R26)', () => {
    saveVisit(t, { shop_id: 'bari', sandwich: { name: 'Italian Sub' }, visit: { date: '2026-12-15', overall: 9 } });
    expect(readDataset(t).shops.find((s) => s.shop_id === 'bari')!.status).toBe('visited');
  });

  it('confirming a visit needs only the sandwich and visit ids', () => {
    saveVisit(t, { sandwich: { sandwich_id: 'red-star-italian' }, visit: { visit_id: 'red-star-italian-1', score_status: 'confirmed' } });
    const home = saveVisit(t, { sandwich: { name: 'BLT', homemade: true }, visit: { date: '2026-12-15', overall: 5 } });
    expect(() => saveVisit(t, { sandwich: { sandwich_id: home.sandwich_id }, visit: { visit_id: home.visit_id, score_status: 'confirmed' } })).not.toThrow();
    expect(readDataset(t).visits[0].score_status).toBe('confirmed');
  });

  it('homemade needs no shop', () => {
    const r = saveVisit(t, { sandwich: { name: 'BLT', homemade: true }, visit: { date: '2026-12-15' } });
    expect(r.shop_id).toBe('');
    expect(readDataset(t).sandwiches.find((s) => s.sandwich_id === r.sandwich_id)!.homemade).toBe(true);
  });

  it('stores whether a sandwich is a build-your-own', () => {
    const r = saveVisit(t, { shop_id: 'red-star', sandwich: { name: 'Turkey Sandwich', custom: true }, visit: { date: '2026-12-15' } });
    expect(readDataset(t).sandwiches.find((s) => s.sandwich_id === r.sandwich_id)!.custom).toBe(true);
    saveVisit(t, { shop_id: 'red-star', sandwich: { sandwich_id: r.sandwich_id, custom: false }, visit: { date: '2026-12-16' } });
    expect(readDataset(t).sandwiches.find((s) => s.sandwich_id === r.sandwich_id)!.custom).toBe(false);
  });

  it('rejects bad input', () => {
    const base = { shop_id: 'red-star', sandwich: { name: 'X' }, visit: { date: '2026-12-15' } };
    expect(() => saveVisit(t, { ...base, visit: { date: '2026-12-15', overall: 11 } })).toThrow(InputError);
    expect(() => saveVisit(t, { ...base, visit: {} })).toThrow('Date is required');
    expect(() => saveVisit(t, { ...base, shop_id: 'nope' })).toThrow('Pick a shop');
    expect(() => saveVisit(t, { ...base, sandwich: { name: 'X', shape: 'Taco' as never } })).toThrow('shape');
    expect(() => saveVisit(t, { ...base, sandwich: { name: '' } })).toThrow('name');
  });
});

describe('saveShop (R7, R31)', () => {
  it('adds a wishlist shop', () => {
    const id = saveShop(t, { name: 'Vinnie’s', address: '1204 W Grand', geography: 'West Town', wishlist_note: 'giardiniera' });
    expect(readDataset(t).shops.find((s) => s.shop_id === id)).toMatchObject({ status: 'wishlist', wishlist_note: 'giardiniera' });
  });
  it('confirms a location and marks a manual chain override', () => {
    saveShop(t, { shop_id: 'red-star', location_confirmed: true, address: '2725 N Milwaukee', chain: 'chain' });
    expect(readDataset(t).shops[0]).toMatchObject({ address: '2725 N Milwaukee', chain: 'chain', chain_override: true, name: 'Red Star' });
  });
});

describe('saveRanking', () => {
  beforeEach(() => {
    upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: 'bari-sub', shop_id: 'bari', name: 'Sub' }, { sandwich_id: 'red-star-club', shop_id: 'red-star', name: 'Club' }]);
  });
  const ranks = () => Object.fromEntries(readDataset(t).sandwiches.map((s) => [s.sandwich_id, s.rank]));

  it('numbers the listed sandwiches from the top and clears the rest', () => {
    expect(saveRanking(t, ['red-star-club', 'red-star-italian', 'bari-sub'])).toBe(3);
    expect(ranks()).toEqual({ 'red-star-italian': 2, 'bari-sub': 3, 'red-star-club': 1 });
    saveRanking(t, ['bari-sub']);
    expect(ranks()).toEqual({ 'red-star-italian': null, 'bari-sub': 1, 'red-star-club': null });
    saveRanking(t, []);
    expect(Object.values(ranks()).every((r) => r == null)).toBe(true);
    expect(readDataset(t).sandwiches.find((s) => s.sandwich_id === 'red-star-italian')).toMatchObject({ name: 'Italian', bread: 'Baguette' });
  });

  it('rejects unknown or repeated sandwiches', () => {
    expect(() => saveRanking(t, ['nope'])).toThrow(InputError);
    expect(() => saveRanking(t, ['bari-sub', 'bari-sub'])).toThrow('twice');
    expect(() => saveRanking(t, 'bari-sub')).toThrow(InputError);
  });
});

describe('saveScores', () => {
  const visit = () => rowsToObjects(t.Visits.read()).find((r) => r.visit_id === 'red-star-italian-1')!;

  it('sets the score and his order, keeping the first original quietly', () => {
    upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: 'red-star-italian', rank: 2 }]);
    expect(saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 8.5 }], order: ['red-star-italian'] })).toBe(1);
    expect(visit()).toMatchObject({ overall: 8.5, original_overall: 7, notes: 'old' });
    expect(readDataset(t).sandwiches[0].rank).toBe(1);
    saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 9 }] });
    expect(visit()).toMatchObject({ overall: 9, original_overall: 7 });
    expect(readDataset(t).sandwiches[0].rank).toBe(1);
    expect(() => saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 5 }], order: ['nope'] })).toThrow(InputError);
    expect(visit().overall).toBe(9);
    expect(readDataset(t).visits[0].overall).toBe(9);
  });

  it('marks a visit that had no score', () => {
    upsert(t.Visits, 'Visits', [{ visit_id: 'v2', sandwich_id: 'red-star-italian', overall: '' }]);
    saveScores(t, { scores: [{ visit_id: 'v2', overall: 5 }] });
    expect(rowsToObjects(t.Visits.read()).find((r) => r.visit_id === 'v2')).toMatchObject({ overall: 5, original_overall: 'none' });
  });

  it('rejects unknown visits and scores outside 1–10', () => {
    expect(() => saveScores(t, { scores: [{ visit_id: 'nope', overall: 5 }] })).toThrow(InputError);
    expect(() => saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 11 }] })).toThrow('1–10');
    expect(() => saveScores(t, { scores: 'x' })).toThrow(InputError);
  });
});

describe('recordHistory', () => {
  const history = () => rowsToObjects(t.History.read()).map((r) => [r.date, r.sandwich_id, r.score, r.place]);
  beforeEach(() => {
    upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: 'red-star-club', shop_id: 'red-star', name: 'Club' }]);
    upsert(t.Visits, 'Visits', [{ visit_id: 'club-1', sandwich_id: 'red-star-club', overall: 8 }]);
  });

  it('logs everyone the first time, then only what changed, one row per sandwich per day', () => {
    expect(recordHistory(t, '2026-12-17')).toBe(2);
    expect(history()).toEqual([['2026-12-17', 'red-star-club', 8, 1], ['2026-12-17', 'red-star-italian', 7, 2]]);
    expect(recordHistory(t, '2026-12-17')).toBe(0);
    // Same day: the Italian jumps to 9 and takes the top spot; both rows for today are overwritten.
    saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 9 }] }, '2026-12-17');
    expect(history()).toEqual([['2026-12-17', 'red-star-club', 8, 2], ['2026-12-17', 'red-star-italian', 9, 1]]);
    // Next day: a new row only for what changed.
    saveScores(t, { scores: [{ visit_id: 'red-star-italian-1', overall: 8.5 }] }, '2026-12-18');
    expect(history()).toEqual([['2026-12-17', 'red-star-club', 8, 2], ['2026-12-17', 'red-star-italian', 9, 1], ['2026-12-18', 'red-star-italian', 8.5, 1]]);
  });
});
