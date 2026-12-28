import type { LatLng } from '../domain/types';
import { NOMINATIM_URL, withTimeout } from './osm';

/**
 * Driving routes and times from the OSRM demo server (OpenStreetMap data, free, no key, light use only:
 * https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server). One route and a table or two per trip.
 */
export const OSRM_URL = 'https://router.project-osrm.org';
/** Shops per table request; the demo server caps how many points one request may have. */
export const TABLE_BATCH = 40;

const pt = (p: LatLng) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;

export interface DriveRoute {
  line: LatLng[];
  /** Seconds. */
  duration: number;
  /** Meters. */
  distance: number;
}

function routeJson<T>(url: string, fetchFn: typeof fetch, trip?: AbortSignal): Promise<T> {
  return withTimeout(async (signal) => {
    const res = await fetchFn(url, { signal });
    if (!res.ok) throw new Error(res.status === 429 ? 'the route server is busy. Try again in a minute.' : `the route server answered ${res.status}`);
    return res.json() as Promise<T>;
  }, 20000, 'the route server', trip);
}

/** The driving route from A to B. Throws when the router can't be reached or finds no road. */
export async function fetchRoute(from: LatLng, to: LatLng, fetchFn: typeof fetch = fetch, signal?: AbortSignal): Promise<DriveRoute> {
  const url = `${OSRM_URL}/route/v1/driving/${pt(from)};${pt(to)}?overview=full&geometries=geojson`;
  const json = await routeJson<{ code: string; routes?: { duration: number; distance: number; geometry: { coordinates: [number, number][] } }[] }>(url, fetchFn, signal);
  const r = json.routes?.[0];
  if (json.code !== 'Ok' || !r) throw new Error('no driving route between those two places');
  return { line: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), duration: r.duration, distance: r.distance };
}

export interface StopTimes {
  fromStart: (number | null)[];
  toEnd: (number | null)[];
}

/**
 * Driving seconds from A to each stop and from each stop to B, in the stops' order. Null where there's no road.
 * Asks in batches so a long list stays under the server's limit.
 */
export async function fetchStopTimes(from: LatLng, to: LatLng, stops: LatLng[], fetchFn: typeof fetch = fetch,
  { signal, onProgress, cache = new Map() }: {
    signal?: AbortSignal; onProgress?: (times: StopTimes) => void; cache?: Map<string, [number | null, number | null]>;
  } = {}): Promise<StopTimes> {
  // A partial result and the final merged list can have different orders, IDs and names at the same point.
  const ends = `${pt(from)};${pt(to)};`;
  const key = (p: LatLng) => ends + pt(p);
  const missing = stops.filter((s) => !cache.has(key(s)));
  const read = (): StopTimes => ({
    fromStart: stops.map((s) => cache.get(key(s))?.[0] ?? null),
    toEnd: stops.map((s) => cache.get(key(s))?.[1] ?? null),
  });
  for (let i = 0; i < missing.length; i += TABLE_BATCH) {
    const batch = missing.slice(i, i + TABLE_BATCH);
    // Points: 0 = A, 1 = B, then the stops. Rows: A and each stop. Columns: B and each stop.
    const idx = batch.map((_, j) => j + 2).join(';');
    const url = `${OSRM_URL}/table/v1/driving/${[from, to, ...batch].map(pt).join(';')}?sources=0;${idx}&destinations=1;${idx}&annotations=duration`;
    const json = await routeJson<{ code: string; durations?: (number | null)[][] }>(url, fetchFn, signal);
    if (json.code !== 'Ok' || !json.durations) throw new Error('the route server could not time those stops');
    const d = json.durations;
    batch.forEach((stop, j) => cache.set(key(stop), [d[0][j + 1] ?? null, d[j + 1]?.[0] ?? null]));
    if (i + batch.length < missing.length) onProgress?.(read());
  }
  return read();
}

export interface FoundPoint extends LatLng { name: string; detail?: string }

/** A typed address or place as one point, leaning toward the Chicago area. Null when nothing matches. */
export async function findPoint(query: string, fetchFn: typeof fetch = fetch, parent?: AbortSignal): Promise<FoundPoint | null> {
  const q = query.trim();
  if (!q) return null;
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'us', viewbox: '-88.6,42.5,-87.3,41.4', bounded: '0' });
  return withTimeout(async (signal) => {
    const res = await fetchFn(`${NOMINATIM_URL}?${params}`, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`place search failed (${res.status})`);
    const [top] = (await res.json()) as { lat: string; lon: string; name?: string; display_name?: string }[];
    if (!top) return null;
    return { lat: Number(top.lat), lng: Number(top.lon), name: top.name || (top.display_name ?? q).split(',')[0] };
  }, 15000, 'place search', parent);
}
