import { describe, expect, it, vi } from 'vitest';
import { handleGet } from './api';
import { FakeTable, fakeTables } from './fakes';
import { CALLS_PER_TILE, DAILY_CALLS, tilesFor, type GooglePlace, type PlacesDeps } from './places';

const withLock = <T,>(fn: () => T) => fn();
const place = (id: string, lat: number, lng: number): GooglePlace => ({
  id, name: `Shop ${id}`, lat, lng, address: '1 Main St, Downers Grove, IL 60515, USA', type: 'sandwich_shop', label: 'Sandwich shop', types: ['sandwich_shop'],
});
// Downers Grove, a little under 3 by 3 tiles.
const BOX = { south: 41.77, west: -88.03, north: 41.81, east: -87.99 };
const params = (b = BOX) => ({ action: 'places', south: String(b.south), west: String(b.west), north: String(b.north), east: String(b.east) });

function setup(now = Date.parse('2026-12-18T20:00:00Z')) {
  const cache = new FakeTable();
  const searchBoxes = vi.fn((boxes: { south: number; west: number }[]) => ({
    places: boxes.map((b, i) => [place(`p${b.south}${b.west}${i}`, b.south + 0.01, b.west + 0.01)]), calls: boxes.length,
  }));
  const searchName = vi.fn(() => ({ places: [place('named', 41.79, -88.01)], calls: 1 }));
  const deps: PlacesDeps = { searchBoxes, searchName, cache, now: () => now, withLock };
  const get = (p: Record<string, string>) => handleGet(p, fakeTables(), { findPlacePhotos: null, withLock, places: deps });
  return { cache, searchBoxes, searchName, deps, get };
}

describe('tilesFor', () => {
  it('covers a box with fixed grid tiles, coarser ones for big boxes, none for huge ones', () => {
    expect(tilesFor(BOX)!.map((t) => t.key)).toEqual(['tile:0.04:1044:-2201', 'tile:0.04:1044:-2200', 'tile:0.04:1045:-2201', 'tile:0.04:1045:-2200']);
    const big = tilesFor({ south: 41.6, west: -88.2, north: 42.0, east: -87.6 })!;
    expect(big[0].key.startsWith('tile:0.16:')).toBe(true);
    expect(big.length).toBeLessThanOrEqual(16);
    expect(tilesFor({ south: 30, west: -100, north: 45, east: -80 })).toBeNull();
    expect(tilesFor({ south: NaN, west: 0, north: 1, east: 1 })).toBeNull();
  });
});

describe('places', () => {
  it('asks Google once per tile and serves the same area from the cache tab after', () => {
    const { get, searchBoxes, cache } = setup();
    const first = get(params()) as unknown as { places: GooglePlace[] };
    expect(searchBoxes).toHaveBeenCalledTimes(1);
    expect(first.places.length).toBeGreaterThan(0);
    expect(cache.values[0]).toEqual(['key', 'fetched_at', 'places']);
    const again = get(params());
    expect(searchBoxes).toHaveBeenCalledTimes(1);
    expect(again).toEqual(first);
  });

  it('only returns places inside the box asked for', () => {
    const { get } = setup();
    const r = get(params({ south: 41.79, west: -88.02, north: 41.8, east: -88.01 })) as unknown as { places: GooglePlace[] };
    for (const p of r.places) expect(p.lat).toBeGreaterThanOrEqual(41.79);
  });

  it('asks again after 30 days', () => {
    const s = setup();
    s.get(params());
    const later = { ...s.deps, now: () => Date.parse('2027-01-20T20:00:00Z') };
    handleGet(params(), fakeTables(), { findPlacePhotos: null, withLock, places: later });
    expect(s.searchBoxes).toHaveBeenCalledTimes(2);
  });

  it('stops calling Google for the day once the budget is spent, and says the answer is partial', () => {
    const s = setup();
    s.cache.values = [['key', 'fetched_at', 'places'], ['calls:2026-12-18', '2026-12-18T19:00:00.000Z', String(DAILY_CALLS - CALLS_PER_TILE)]];
    const r = s.get(params()) as { partial?: boolean };
    expect(s.searchBoxes).toHaveBeenCalledTimes(1);
    expect(s.searchBoxes.mock.calls[0][0]).toHaveLength(1);
    expect(r.partial).toBe(true);
    s.get(params({ south: 41.9, west: -87.7, north: 41.91, east: -87.69 }));
    expect(s.searchBoxes).toHaveBeenCalledTimes(1);
  });

  it('refuses boxes that are too big, and says so when no Places key is set up', () => {
    const s = setup();
    expect(s.get(params({ south: 30, west: -100, north: 45, east: -80 }))).toEqual({ ok: true, places: [], too_big: true });
    expect(s.searchBoxes).not.toHaveBeenCalled();
    expect(handleGet(params(), fakeTables(), { findPlacePhotos: null, withLock })).toEqual({ ok: true, places: [], enabled: false });
  });

  it('searches by name once per query and neighborhood', () => {
    const s = setup();
    const p = { action: 'placesByName', q: 'Rye Deli', lat: '41.791', lng: '-88.012' };
    expect(s.get(p)).toMatchObject({ ok: true, places: [{ id: 'named' }] });
    expect(s.searchName).toHaveBeenCalledWith('rye deli', { lat: 41.8, lng: -88 });
    s.get({ ...p, q: 'rye  DELI', lat: '41.79' });
    expect(s.searchName).toHaveBeenCalledTimes(1);
    expect(s.get({ action: 'placesByName', q: '' })).toMatchObject({ ok: false });
  });
});
