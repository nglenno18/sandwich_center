import { describe, expect, it, vi } from 'vitest';
import type { AreaGeometry } from '../domain/area';
import { fetchAreaBoundary, fetchSandwichPlaces, NOMINATIM_URL, OVERPASS_MIRROR_URL, OVERPASS_URL } from './osm';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}
const store = () => new MemStorage() as unknown as Storage;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const square: AreaGeometry = { type: 'Polygon', coordinates: [[[-87.69, 41.88], [-87.65, 41.88], [-87.65, 41.91], [-87.69, 41.91], [-87.69, 41.88]]] };
const shopPts = [{ lat: 41.9, lng: -87.67 }];

describe('fetchAreaBoundary', () => {
  it('asks Nominatim for an outline and caches it', async () => {
    const s = store();
    const f = vi.fn(async () => json([{ geojson: square, display_name: 'Hinsdale' }]));
    const b = await fetchAreaBoundary('Hinsdale', 'suburb', shopPts, f as typeof fetch, s);
    expect(b).toMatchObject({ approximate: false, source: 'Hinsdale' });
    const url = new URL((f.mock.calls[0] as unknown as [string])[0]);
    expect(`${url.origin}${url.pathname}`).toBe(NOMINATIM_URL);
    expect(url.searchParams.get('q')).toBe('Hinsdale, Illinois');
    expect(url.searchParams.get('polygon_geojson')).toBe('1');
    await fetchAreaBoundary('Hinsdale', 'suburb', shopPts, f as typeof fetch, s);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('falls back to a circle around the shops when there is no outline or the call fails', async () => {
    const none = await fetchAreaBoundary('Gladstone Park', 'chicago', shopPts, (async () => json([])) as typeof fetch, store());
    expect(none.approximate).toBe(true);
    const down = await fetchAreaBoundary('Gladstone Park', 'chicago', shopPts, (async () => { throw new TypeError('offline'); }) as typeof fetch, store());
    expect(down.approximate).toBe(true);
  });
});

describe('Chicago neighborhoods', () => {
  it('use the bundled city outline without calling Nominatim', async () => {
    const f = vi.fn(async () => json([]));
    const b = await fetchAreaBoundary('Bucktown', 'chicago', [{ lat: 41.9214, lng: -87.6778 }], f as typeof fetch, store());
    expect(b.approximate).toBe(false);
    expect(b.source).toContain('City of Chicago');
    expect(f).not.toHaveBeenCalled();
  });
  it('fall back to Nominatim when the city has no such neighborhood', async () => {
    const f = vi.fn(async () => json([{ geojson: square, display_name: 'Ravenswood' }]));
    const b = await fetchAreaBoundary('Ravenswood', 'chicago', shopPts, f as typeof fetch, store());
    expect(b.source).toBe('Ravenswood');
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('fetchSandwichPlaces', () => {
  it('tries the mirror when the main Overpass server fails', async () => {
    const f = vi.fn(async (url: string) => (url === OVERPASS_URL ? json({}, 504) : json({ elements: [] })));
    await fetchSandwichPlaces({ geometry: square, approximate: false, source: '' }, f as unknown as typeof fetch, store());
    expect(f.mock.calls.map((c) => c[0])).toEqual([OVERPASS_URL, OVERPASS_MIRROR_URL]);
  });
  it('posts an Overpass query and caches the answer', async () => {
    const s = store();
    const f = vi.fn(async () => json({ elements: [{ type: 'node', id: 9, lat: 41.9, lon: -87.66, tags: { name: 'Bari', shop: 'deli' } }] }));
    const places = await fetchSandwichPlaces({ geometry: square, approximate: false, source: '' }, f as typeof fetch, s);
    expect(places.map((p) => p.name)).toEqual(['Bari']);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(OVERPASS_URL);
    expect(init.method).toBe('POST');
    expect(new URLSearchParams(init.body as string).get('data')).toContain('"shop"="deli"');
    await fetchSandwichPlaces({ geometry: square, approximate: false, source: '' }, f as typeof fetch, s);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('explains a rate limit', async () => {
    await expect(fetchSandwichPlaces({ geometry: square, approximate: false, source: '' }, (async () => json({}, 429)) as typeof fetch, store()))
      .rejects.toThrow('busy');
  });
});
