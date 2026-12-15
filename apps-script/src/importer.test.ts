import { describe, expect, it, vi } from 'vitest';
import { fakeTables } from './fakes';
import { runImport, type Bundle } from './importer';
import { readDataset } from './store';

function bundle(): Bundle {
  return {
    version: 1,
    shops: [
      { shop_id: 'rs', name: 'Red Star', status: 'visited', address: '1 Main', geography: 'Logan Square', chain: 'local', location_confirmed: false },
      { shop_id: 'bari', name: 'Bari', status: 'wishlist', address: '', wishlist_note: 'sub' },
    ],
    sandwiches: [{ sandwich_id: 'rs-it', shop_id: 'rs', name: 'Italian', homemade: false, compare_to: '' }],
    visits: [
      { visit_id: 'rs-it-1', sandwich_id: 'rs-it', date: '', overall: 7, score_status: 'draft', notes: 'crusty', source_order: 11 },
      { visit_id: 'rs-it-2', sandwich_id: 'rs-it', date: '', overall: 6, score_status: 'draft', notes: '', source_order: 12 },
    ],
    photos: [{ file: 'abc.jpg', visit_id: 'rs-it-1' }],
    geocode: { rs: '1 Main, Chicago', bari: 'Bari Foods Chicago' },
    lists: { bread: ['Baguette'], meat: ['Turkey'] },
  };
}

function deps() {
  return {
    storePhoto: vi.fn((f: string) => `drive-${f}`),
    geocode: vi.fn((q: string) => (q.startsWith('1 Main') ? { lat: 41.9, lng: -87.7 } : null)),
  };
}

describe('runImport (R2, R3, R36)', () => {
  it('loads shops, sandwiches, visits, photos and coordinates', () => {
    const t = fakeTables();
    const d = deps();
    const r = runImport(bundle(), t, d);
    expect(r.visits).toEqual({ inserted: 2, updated: 0 });
    expect(r.geocoded).toEqual(['rs']);
    expect(r.geocodeFailed).toEqual(['bari']);
    const data = readDataset(t);
    expect(data.shops.find((s) => s.shop_id === 'rs')).toMatchObject({ lat: 41.9, lng: -87.7, location_confirmed: false });
    expect(data.shops.find((s) => s.shop_id === 'bari')).toMatchObject({ status: 'wishlist', lat: null });
    expect(data.visits[0].photo_id).toBe('drive-abc.jpg');
    expect(data.lists).toEqual({ bread: ['Baguette'], meat: ['Turkey'] });
  });

  it('re-running adds no rows and keeps edits made in the Sheet', () => {
    const t = fakeTables();
    runImport(bundle(), t, deps());
    // Nolan confirms a score and fixes a location by hand.
    const v = t.Visits.values;
    v[1][v[0].indexOf('overall')] = 9;
    v[1][v[0].indexOf('score_status')] = 'confirmed';
    const sh = t.Shops.values;
    sh[1][sh[0].indexOf('lat')] = 42.0;
    const counts = [t.Shops.values.length, t.Sandwiches.values.length, t.Visits.values.length];
    const d = deps();
    const r = runImport(bundle(), t, d);
    expect([t.Shops.values.length, t.Sandwiches.values.length, t.Visits.values.length]).toEqual(counts);
    expect(r.visits).toEqual({ inserted: 0, updated: 2 });
    const data = readDataset(t);
    expect(data.visits[0]).toMatchObject({ overall: 9, score_status: 'confirmed' });
    expect(data.shops[0].lat).toBe(42.0);
    // Shops that already have coordinates aren't geocoded again.
    expect(d.geocode).not.toHaveBeenCalledWith('1 Main, Chicago');
  });

  it('a later bundle with photo dates fills undated visits', () => {
    const t = fakeTables();
    runImport(bundle(), t, deps());
    const b = bundle();
    b.visits[0] = { ...b.visits[0], date: '2023-05-01' };
    runImport(b, t, deps());
    expect(readDataset(t).visits[0]).toMatchObject({ date: '2023-05-01', date_quality: 'exact' });
  });

  it('rejects unknown bundle versions', () => {
    expect(() => runImport({ ...bundle(), version: 2 }, fakeTables(), deps())).toThrow(/version/);
  });
});
