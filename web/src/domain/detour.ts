import type { Bbox } from './area';
import type { LatLng } from './types';
import { distanceKm } from './logic';

/** Detour tab: sandwich shops near a drive from A to B, and how many extra minutes each one adds. */

export const DETOUR_LIMITS = [10, 20, 30] as const;
export type DetourLimit = (typeof DETOUR_LIMITS)[number];
/** The widest limit decides which shops are worth asking the router about; the chips then only filter. */
export const MAX_DETOUR_MIN = DETOUR_LIMITS[DETOUR_LIMITS.length - 1];

/**
 * How far off the route (straight line) a shop can be and still fit in the widest limit. A shop that far off
 * means about twice that distance of extra driving; at city speeds (~40 km/h) 30 minutes (less the stop itself) is
 * about 17 km there and back, so 9 km each way, with a little room for roads that run the wrong way.
 */
export const CORRIDOR_KM = 9;

/** Equirectangular projection around a latitude, in km: fine for the few-km distances used here. */
function project(p: LatLng, lat0: number): [number, number] {
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  return [p.lng * kx, p.lat * 110.574];
}

/**
 * Where a point sits relative to a route line: how far off it is (km) and how far along the route its nearest
 * point is (km from the start).
 */
export function nearestOnLine(p: LatLng, line: LatLng[]): { offKm: number; alongKm: number } {
  if (!line.length) return { offKm: Infinity, alongKm: 0 };
  if (line.length === 1) return { offKm: distanceKm(p, line[0]), alongKm: 0 };
  const lat0 = p.lat;
  const [px, py] = project(p, lat0);
  let best = { offKm: Infinity, alongKm: 0 };
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = project(line[i], lat0);
    const [bx, by] = project(line[i + 1], lat0);
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const cx = ax + t * dx, cy = ay + t * dy;
    const off = Math.hypot(px - cx, py - cy);
    const segLen = Math.sqrt(len2);
    if (off < best.offKm) best = { offKm: off, alongKm: walked + t * segLen };
    walked += segLen;
  }
  return best;
}

/** Total length of a line, km. */
export function lineKm(line: LatLng[]): number {
  let km = 0;
  for (let i = 1; i < line.length; i++) km += distanceKm(line[i - 1], line[i]);
  return km;
}

/**
 * Thin a long route line to at most `max` points, evenly spaced along it, keeping both ends: enough for the
 * Overpass corridor search and for measuring "how far along", without sending thousands of points.
 */
export function thinLine(line: LatLng[], max = 60): LatLng[] {
  if (line.length <= max) return line;
  const step = (line.length - 1) / (max - 1);
  const out: LatLng[] = [];
  for (let i = 0; i < max; i++) out.push(line[Math.round(i * step)]);
  return out;
}

export interface Candidate extends LatLng { id: string }

/** At most four of the provider's coarsest 0.32° tiles per axis, even across a tile boundary. */
export function canSearchMap(b: Bbox): boolean {
  const width = b.east - b.west, height = b.north - b.south;
  return width > 0 && width <= 0.96 && height > 0 && height <= 0.96
    && b.west >= -180 && b.east <= 180 && b.south >= -90 && b.north <= 90;
}

/** Spread the first timing batch across the whole view. Keep every remaining candidate for later batches. */
export function areaCandidates<T extends Candidate>(items: T[], box: Bbox, from: LatLng, to: LatLng): T[] {
  const counts = new Map<number, number>();
  const cell = (n: number, lo: number, hi: number) => Math.min(3, Math.floor(4 * (n - lo) / (hi - lo)));
  return items.filter((p) => p.lat >= box.south && p.lat <= box.north && p.lng >= box.west && p.lng <= box.east
    && distanceKm(p, from) > 0.15 && distanceKm(p, to) > 0.15)
    .map((point) => {
      const key = cell(point.lat, box.south, box.north) * 4 + cell(point.lng, box.west, box.east);
      const round = counts.get(key) ?? 0;
      counts.set(key, round + 1);
      return { point, round };
    }).sort((a, b) => a.round - b.round).map((row) => row.point);
}

/**
 * Shops near enough to the route to ask the router about, nearest to the route first, at most `max`.
 * Each keeps how far off and how far along the route it is.
 */
export function corridorCandidates<T extends Candidate>(items: T[], line: LatLng[], max = 80, corridorKm = CORRIDOR_KM):
  (T & { offKm: number; alongKm: number })[] {
  const near = items
    .map((it) => ({ ...it, ...nearestOnLine(it, line) }))
    .filter((it) => it.offKm <= corridorKm)
    .sort((a, b) => a.offKm - b.offKm);
  if (near.length <= max) return near;
  // Spread the picks along the whole drive: a busy downtown start shouldn't use up every slot and leave the
  // middle of the route empty. Take the closest one from each stretch in turn, then the next closest, and so on.
  const stretches = new Map<number, typeof near>();
  for (const it of near) {
    const k = Math.floor(it.alongKm / SPREAD_KM);
    if (!stretches.has(k)) stretches.set(k, []);
    stretches.get(k)!.push(it);
  }
  const lists = [...stretches.values()];
  const picked: typeof near = [];
  for (let round = 0; picked.length < max; round++) {
    let any = false;
    for (const l of lists) {
      if (round < l.length && picked.length < max) { picked.push(l[round]); any = true; }
    }
    if (!any) break;
  }
  return picked.sort((a, b) => a.offKm - b.offKm);
}

/** Length of route stretch (km) that shares the candidate slots evenly. */
const SPREAD_KM = 2;

/**
 * The router knows speed limits, not traffic, so its times run short in real driving (a 48 min route took 69 on a
 * Saturday afternoon). Times are scaled by a typical-traffic factor: heavier in weekday rush hours.
 */
export function trafficFactor(at: Date): number {
  const day = at.getDay();
  const h = at.getHours() + at.getMinutes() / 60;
  const weekday = day >= 1 && day <= 5;
  return weekday && ((h >= 6.5 && h < 9.5) || (h >= 15.5 && h < 19)) ? 1.7 : 1.45;
}

/** Pulling off, parking and getting back on the road: what a stop costs beyond the extra driving. */
export const STOP_MINUTES = 4;

/**
 * Extra minutes for each stop from a duration table: (A→stop + stop→B − A→B) in typical traffic, plus the time
 * the stop itself takes. Router seconds in, whole minutes out. Null where the router found no road.
 */
export function detourMinutes(direct: number, fromStart: (number | null)[], toEnd: (number | null)[], factor = 1, stopMin = 0): (number | null)[] {
  return fromStart.map((a, i) => {
    const b = toEnd[i];
    if (a == null || b == null) return null;
    return Math.max(0, Math.round((Math.max(0, a + b - direct) * factor) / 60)) + stopMin;
  });
}

export type DetourSort = 'detour' | 'route';

/** Shortest detour first (ties: earlier on the route), or in order along the route. */
export function sortStops<T extends { minutes: number; alongKm: number; name: string }>(stops: T[], sort: DetourSort): T[] {
  return [...stops].sort((a, b) => (sort === 'detour'
    ? a.minutes - b.minutes || a.alongKm - b.alongKm
    : a.alongKm - b.alongKm || a.minutes - b.minutes) || a.name.localeCompare(b.name));
}

/** Google Maps driving directions from A to B with one stop on the way. */
export function directionsWithStop(from: LatLng, to: LatLng, stop: LatLng): string {
  const f = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const q = new URLSearchParams({ api: '1', origin: f(from), destination: f(to), waypoints: f(stop), travelmode: 'driving' });
  return `https://www.google.com/maps/dir/?${q}`;
}

/**
 * Boxes that cover a route in pieces of about `chunkKm`, each padded `padKm` on every side, for searching new
 * places along it. Box searches are quick on the map servers; one search "around" a long line often times out.
 */
export function routeBoxes(line: LatLng[], chunkKm = 8, padKm = 2.5): { south: number; west: number; north: number; east: number }[] {
  if (!line.length) return [];
  const boxes: { south: number; west: number; north: number; east: number }[] = [];
  let chunk: LatLng[] = [line[0]];
  let km = 0;
  const close = () => {
    const lat = chunk.reduce((n, p) => n + p.lat, 0) / chunk.length;
    const dLat = padKm / 110.574;
    const dLng = padKm / (111.32 * Math.cos((lat * Math.PI) / 180));
    boxes.push({
      south: Math.min(...chunk.map((p) => p.lat)) - dLat, north: Math.max(...chunk.map((p) => p.lat)) + dLat,
      west: Math.min(...chunk.map((p) => p.lng)) - dLng, east: Math.max(...chunk.map((p) => p.lng)) + dLng,
    });
  };
  for (let i = 1; i < line.length; i++) {
    km += distanceKm(line[i - 1], line[i]);
    chunk.push(line[i]);
    if (km >= chunkKm && i < line.length - 1) {
      close();
      chunk = [line[i]];
      km = 0;
    }
  }
  if (chunk.length > 1 || !boxes.length) close();
  return boxes;
}
