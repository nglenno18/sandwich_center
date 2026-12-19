import type { AreaBoundary, Bbox, OtherShop } from '../domain/area';
import { boxGeometry } from '../domain/nearby';
import type { LatLng } from '../domain/types';
import { fetchSandwichPlaces, NOMINATIM_URL } from './osm';

/**
 * Driving routes and times from the OSRM demo server (OpenStreetMap data, free, no key, light use only:
 * https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server). One route and a table or two per trip.
 */
export const OSRM_URL = 'https://router.project-osrm.org';
/** Shops per table request; the demo server caps how many points one request may have. */
const TABLE_BATCH = 40;

const pt = (p: LatLng) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;

export interface DriveRoute {
  line: LatLng[];
  /** Seconds. */
  duration: number;
  /** Meters. */
  distance: number;
}

/** The driving route from A to B. Throws when the router can't be reached or finds no road. */
export async function fetchRoute(from: LatLng, to: LatLng, fetchFn: typeof fetch = fetch): Promise<DriveRoute> {
  const res = await fetchFn(`${OSRM_URL}/route/v1/driving/${pt(from)};${pt(to)}?overview=full&geometries=geojson`);
  if (!res.ok) throw new Error(res.status === 429 ? 'the route server is busy. Try again in a minute.' : `the route server answered ${res.status}`);
  const json = await res.json() as { code: string; routes?: { duration: number; distance: number; geometry: { coordinates: [number, number][] } }[] };
  const r = json.routes?.[0];
  if (json.code !== 'Ok' || !r) throw new Error('no driving route between those two places');
  return { line: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), duration: r.duration, distance: r.distance };
}

/**
 * Driving seconds from A to each stop and from each stop to B, in the stops' order. Null where there's no road.
 * Asks in batches so a long list stays under the server's limit.
 */
export async function fetchStopTimes(from: LatLng, to: LatLng, stops: LatLng[], fetchFn: typeof fetch = fetch):
  Promise<{ fromStart: (number | null)[]; toEnd: (number | null)[] }> {
  const fromStart: (number | null)[] = [];
  const toEnd: (number | null)[] = [];
  for (let i = 0; i < stops.length; i += TABLE_BATCH) {
    const batch = stops.slice(i, i + TABLE_BATCH);
    // Points: 0 = A, 1 = B, then the stops. Rows: A and each stop. Columns: B and each stop.
    const idx = batch.map((_, j) => j + 2).join(';');
    const url = `${OSRM_URL}/table/v1/driving/${[from, to, ...batch].map(pt).join(';')}?sources=0;${idx}&destinations=1;${idx}&annotations=duration`;
    const res = await fetchFn(url);
    if (!res.ok) throw new Error(res.status === 429 ? 'the route server is busy. Try again in a minute.' : `the route server answered ${res.status}`);
    const json = await res.json() as { code: string; durations?: (number | null)[][] };
    if (json.code !== 'Ok' || !json.durations) throw new Error('the route server could not time those stops');
    const d = json.durations;
    batch.forEach((_, j) => {
      fromStart.push(d[0][j + 1] ?? null); // A → stop j
      toEnd.push(d[j + 1]?.[0] ?? null); // stop j → B
    });
  }
  return { fromStart, toEnd };
}

/**
 * Sandwich places (OpenStreetMap and Google, cached on the device like the other searches) in each box,
 * two boxes at a time. A box that fails is skipped; `failed` counts them.
 */
export async function fetchPlacesInBoxes(boxes: Bbox[], search: (b: AreaBoundary) => Promise<OtherShop[]> = (b) => fetchSandwichPlaces(b)):
  Promise<{ places: OtherShop[]; failed: number }> {
  const places: OtherShop[] = [];
  let failed = 0;
  for (let i = 0; i < boxes.length; i += 2) {
    const got = await Promise.allSettled(boxes.slice(i, i + 2).map((b) => search({ geometry: boxGeometry(b), approximate: true, source: '' })));
    for (const g of got) if (g.status === 'fulfilled') places.push(...g.value); else failed++;
  }
  return { places, failed };
}

export interface FoundPoint extends LatLng { name: string }

/** A typed address or place as one point, leaning toward the Chicago area. Null when nothing matches. */
export async function findPoint(query: string, fetchFn: typeof fetch = fetch): Promise<FoundPoint | null> {
  const q = query.trim();
  if (!q) return null;
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'us', viewbox: '-88.6,42.5,-87.3,41.4', bounded: '0' });
  const res = await fetchFn(`${NOMINATIM_URL}?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`place search failed (${res.status})`);
  const [top] = (await res.json()) as { lat: string; lon: string; name?: string; display_name?: string }[];
  if (!top) return null;
  return { lat: Number(top.lat), lng: Number(top.lon), name: top.name || (top.display_name ?? q).split(',')[0] };
}
