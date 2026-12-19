/**
 * Sandwich shops from Google Places, for the app's New mode and area pages. OpenStreetMap misses many suburban
 * shops; Google lists them. Each search is cached in its own "Places cache" tab for 30 days, so an area costs one
 * Google search a month however often anyone opens it, and a daily cap keeps a runaway client (or a stranger who
 * found the public URL) from running up the bill.
 */
import type { Cell } from './rows';
import type { Table } from './store';
import type { GooglePlace } from '../../web/src/domain/api-types';

export type { GooglePlace };

export interface Box { south: number; west: number; north: number; east: number }

/** Tile sizes in degrees, finest first. A search uses the finest one that covers the box in MAX_TILES tiles. */
export const TILE_DEGREES = [0.04, 0.08, 0.16, 0.32];
export const MAX_TILES = 16;
/** Google calls a day at most (a tile takes up to 3: one per page of 20). */
export const DAILY_CALLS = 150;
export const CALLS_PER_TILE = 3;
export const CACHE_DAYS = 30;
export const CACHE_HEADERS = ['key', 'fetched_at', 'places'];

export interface Tile { key: string; box: Box }

/** The fixed grid tiles that cover a box, or null when the box is too big to search (zoomed far out). */
export function tilesFor(b: Box): Tile[] | null {
  if (![b.south, b.west, b.north, b.east].every(Number.isFinite) || b.north < b.south || b.east < b.west) return null;
  for (const s of TILE_DEGREES) {
    const i0 = Math.floor(b.south / s), i1 = Math.floor(b.north / s);
    const j0 = Math.floor(b.west / s), j1 = Math.floor(b.east / s);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > MAX_TILES) continue;
    const tiles: Tile[] = [];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const r = (x: number) => Math.round(x * 1e6) / 1e6;
        tiles.push({ key: `tile:${s}:${i}:${j}`, box: { south: r(i * s), north: r((i + 1) * s), west: r(j * s), east: r((j + 1) * s) } });
      }
    }
    return tiles;
  }
  return null;
}

/** The cache tab, read once per request. Keys are tiles, name searches and a call count per day. */
export class PlacesCache {
  private rows: Cell[][];
  constructor(private table: Table) {
    this.rows = table.read();
    if (!this.rows.length) this.rows = [CACHE_HEADERS];
  }
  private find(key: string) {
    return this.rows.findIndex((r, i) => i > 0 && String(r[0]) === key);
  }
  /** A cached value younger than CACHE_DAYS, or null. */
  get<T>(key: string, now: number): T | null {
    const r = this.rows[this.find(key)];
    if (!r) return null;
    const at = Date.parse(String(r[1]));
    if (!(now - at < CACHE_DAYS * 864e5)) return null;
    try { return JSON.parse(String(r[2])) as T; } catch { return null; }
  }
  put(key: string, value: unknown, now: number) {
    const row = [key, new Date(now).toISOString(), JSON.stringify(value)];
    const i = this.find(key);
    if (i > 0) this.rows[i] = row; else this.rows.push(row);
  }
  callsOn(day: string): number {
    const r = this.rows[this.find(`calls:${day}`)];
    return r ? Number(r[2]) || 0 : 0;
  }
  addCalls(day: string, n: number, now: number) {
    if (!n) return;
    // Old day counters go, so the tab doesn't grow forever.
    this.rows = this.rows.filter((r, i) => i === 0 || !String(r[0]).startsWith('calls:') || String(r[0]) === `calls:${day}`);
    this.put(`calls:${day}`, this.callsOn(day) + n, now);
  }
  save() {
    this.table.write(this.rows);
  }
}

export interface PlacesDeps {
  /** Search Google for sandwich places in each box, in parallel. Returns the places per box and the calls it took. */
  searchBoxes: (boxes: Box[]) => { places: GooglePlace[][]; calls: number };
  /** Search Google for places named like a query near a point. */
  searchName: (query: string, at: { lat: number; lng: number }) => { places: GooglePlace[]; calls: number };
  cache: Table;
  now: () => number; // ms
  withLock: <T>(fn: () => T) => T;
}

const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

/** Google's sandwich places in a box: cached tiles from the sheet, the rest from Google while the day's budget lasts. */
export function placesInBox(b: Box, deps: PlacesDeps): { ok: true; places: GooglePlace[]; partial?: boolean; too_big?: boolean } {
  const tiles = tilesFor(b);
  if (!tiles) return { ok: true, places: [], too_big: true };
  return deps.withLock(() => {
    const now = deps.now();
    const cache = new PlacesCache(deps.cache);
    const found = new Map<string, GooglePlace>();
    const add = (ps: GooglePlace[]) => ps.forEach((p) => found.set(p.id, p));
    const missing: Tile[] = [];
    for (const t of tiles) {
      const hit = cache.get<GooglePlace[]>(t.key, now);
      if (hit) add(hit); else missing.push(t);
    }
    const budget = Math.max(0, Math.floor((DAILY_CALLS - cache.callsOn(day(now))) / CALLS_PER_TILE));
    const todo = missing.slice(0, budget);
    if (todo.length) {
      const res = deps.searchBoxes(todo.map((t) => t.box));
      todo.forEach((t, i) => { cache.put(t.key, res.places[i] ?? [], now); add(res.places[i] ?? []); });
      cache.addCalls(day(now), res.calls, now);
      cache.save();
    }
    const inBox = [...found.values()].filter((p) => p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east);
    return { ok: true as const, places: inBox, ...(todo.length < missing.length ? { partial: true } : {}) };
  });
}

/** Places named like what he typed, near a point (rounded to about 10 km so nearby searches share the cache). */
export function placesByName(query: string, at: { lat: number; lng: number }, deps: PlacesDeps): { ok: boolean; places: GooglePlace[]; error?: string; partial?: boolean } {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  if (!q || !Number.isFinite(at.lat) || !Number.isFinite(at.lng)) return { ok: false, places: [], error: 'Search text and a location are required' };
  const near = { lat: Math.round(at.lat * 10) / 10, lng: Math.round(at.lng * 10) / 10 };
  const key = `name:${q}:${near.lat},${near.lng}`;
  return deps.withLock(() => {
    const now = deps.now();
    const cache = new PlacesCache(deps.cache);
    const hit = cache.get<GooglePlace[]>(key, now);
    if (hit) return { ok: true, places: hit };
    if (cache.callsOn(day(now)) + 1 > DAILY_CALLS) return { ok: true, places: [], partial: true };
    const res = deps.searchName(q, near);
    cache.put(key, res.places, now);
    cache.addCalls(day(now), res.calls, now);
    cache.save();
    return { ok: true, places: res.places };
  });
}
