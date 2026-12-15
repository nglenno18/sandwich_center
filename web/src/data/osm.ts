import {
  areaQuery, circleAround, geometryBbox, overpassQuery, parseOverpass, pickBoundary,
  type AreaBoundary, type OtherShop,
} from '../domain/area';
import type { LatLng, Shop } from '../domain/types';

/**
 * Free OpenStreetMap services, no key needed. Both ask for light use, so answers are cached
 * on the device for a week and each area costs at most one call to each.
 *   Nominatim (area outlines): https://operations.osmfoundation.org/policies/nominatim/
 *   Overpass (shops in the area): https://wiki.openstreetmap.org/wiki/Overpass_API
 */
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const WEEK = 7 * 24 * 3600 * 1000;
const PREFIX = 'sandwich-log:osm:v1:';

function cached<T>(key: string, storage: Storage | undefined): T | null {
  try {
    const raw = storage?.getItem(PREFIX + key);
    if (!raw) return null;
    const { at, value } = JSON.parse(raw) as { at: number; value: T };
    return Date.now() - at < WEEK ? value : null;
  } catch {
    return null;
  }
}

function remember(key: string, value: unknown, storage: Storage | undefined) {
  try {
    storage?.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }));
  } catch {
    // Storage full: skip the cache.
  }
}

const defaultStorage = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

/** The area's outline from OpenStreetMap, or a circle around his shops when none fits. Never throws. */
export async function fetchAreaBoundary(
  area: string, areaType: Shop['area_type'], shopPoints: LatLng[],
  fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
): Promise<AreaBoundary> {
  const q = areaQuery(area, areaType);
  const fallback: AreaBoundary = { geometry: circleAround(shopPoints), approximate: true, source: '' };
  const hit = cached<AreaBoundary | 'none'>(`area:${q}`, storage);
  if (hit === 'none') return fallback;
  if (hit) return hit;
  try {
    const params = new URLSearchParams({ q, format: 'jsonv2', polygon_geojson: '1', polygon_threshold: '0.0002', limit: '5', countrycodes: 'us' });
    const res = await fetchFn(`${NOMINATIM_URL}?${params}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return fallback;
    const found = pickBoundary(await res.json(), shopPoints);
    remember(`area:${q}`, found ?? 'none', storage);
    return found ?? fallback;
  } catch {
    return fallback;
  }
}

/** Sandwich places inside the area's bounding box. Throws on a network or server error. */
export async function fetchSandwichPlaces(
  boundary: AreaBoundary, fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
): Promise<OtherShop[]> {
  const query = overpassQuery(geometryBbox(boundary.geometry));
  const hit = cached<OtherShop[]>(`shops:${query}`, storage);
  if (hit) return hit;
  const res = await fetchFn(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }).toString(),
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'The map service is busy. Try again in a minute.' : `Map service error ${res.status}`);
  const places = parseOverpass(await res.json());
  remember(`shops:${query}`, places, storage);
  return places;
}
