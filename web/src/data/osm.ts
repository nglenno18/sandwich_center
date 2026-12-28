import {
  areaQuery, fromGoogle, overpassQueryBoxes, matchCityNeighborhood, mergeFound, nameQuery, circleAround, geometryBbox, overpassQuery, parseOverpass, pickBoundary,
  type AreaBoundary, type Bbox, type OtherShop,
} from '../domain/area';
import { pickPlace, placeQuery, type OverpassPlace, type PlaceDetails } from '../domain/place';
import type { LatLng, Shop } from '../domain/types';
import type { GooglePlace } from '../domain/api-types';
import { fetchGooglePlaces, fetchGooglePlacesByName } from './api';

/**
 * Chicago neighborhoods use the City of Chicago's official boundaries (98 neighborhoods, bundled and
 * loaded only when needed), since OpenStreetMap has no outline for many of them (Bucktown, Wrigleyville).
 * Everything else uses free OpenStreetMap services, no key needed. Both ask for light use, so answers are cached
 * on the device for a week and each area costs at most one call to each.
 *   Nominatim (area outlines): https://operations.osmfoundation.org/policies/nominatim/
 *   Overpass (shops in the area): https://wiki.openstreetmap.org/wiki/Overpass_API
 */
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
/**
 * Public Overpass servers, tried in order until one answers with data. private.coffee and VK allow use from apps
 * with no rate limit; the main FOSSGIS server discourages app traffic and now often answers app requests with an
 * XML/HTML error page, so it is last.
 */
export const OVERPASS_URLS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
export const CITY_SOURCE = 'City of Chicago neighborhood boundaries';
const WEEK = 7 * 24 * 3600 * 1000;
const PREFIX = 'sandwich-log:osm:v5:'; // v5: no Italian beef stands, so drop answers cached under older ones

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

type CityOutlines = Record<string, AreaBoundary['geometry']>;
const loadCity = async (): Promise<CityOutlines> => (await import('./chicago-neighborhoods.json')).default as unknown as CityOutlines;

/** The official outline for a Chicago neighborhood, if the city has one by that name near his shops. */
export async function cityBoundary(area: string, shopPoints: LatLng[], load: () => Promise<CityOutlines> = loadCity): Promise<AreaBoundary | null> {
  try {
    const outlines = await load();
    const name = matchCityNeighborhood(area, Object.keys(outlines));
    return name ? pickBoundary([{ geojson: outlines[name], display_name: `${name} · ${CITY_SOURCE}` }], shopPoints) : null;
  } catch {
    return null;
  }
}

/**
 * The area's outline: the city's for Chicago neighborhoods, otherwise OpenStreetMap's,
 * otherwise a circle around his shops. Never throws.
 */
export async function fetchAreaBoundary(
  area: string, areaType: Shop['area_type'], shopPoints: LatLng[],
  fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
  loadCityOutlines: () => Promise<CityOutlines> = loadCity,
): Promise<AreaBoundary> {
  if (areaType !== 'suburb') {
    const city = await cityBoundary(area, shopPoints, loadCityOutlines);
    if (city) return city;
  }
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

/** How far a typed place reaches at most, in degrees each way from its middle (about 4 miles), so "Chicago" stays searchable. */
const PLACE_HALF_SPAN = 0.06;

/**
 * A neighborhood, town or address he typed in New mode, as a box to search for sandwich shops. Leans toward
 * the Chicago area; null when nothing matches. Cached like the area outlines. Throws on a network error.
 */
export async function findPlace(
  query: string, fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
): Promise<{ name: string; box: Bbox } | null> {
  const q = query.trim();
  if (!q) return null;
  const key = `place:${q.toLowerCase()}`;
  const hit = cached<{ name: string; box: Bbox } | 'none'>(key, storage);
  if (hit) return hit === 'none' ? null : hit;
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'us', viewbox: '-88.6,42.5,-87.3,41.4', bounded: '0' });
  const res = await fetchFn(`${NOMINATIM_URL}?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`place search failed (${res.status})`);
  const [top] = (await res.json()) as { boundingbox?: string[]; lat: string; lon: string; name?: string; display_name?: string }[];
  if (!top) { remember(key, 'none', storage); return null; }
  const [s, n, w, e] = (top.boundingbox ?? []).map(Number);
  const lat = Number(top.lat), lng = Number(top.lon);
  const half = (lo: number, hi: number, min: number) => Math.min(Math.max((hi - lo) / 2, min), PLACE_HALF_SPAN) || min;
  const dLat = Number.isFinite(s) ? half(s, n, 0.008) : 0.008;
  const dLng = Number.isFinite(w) ? half(w, e, 0.01) : 0.01;
  const found = { name: top.name || (top.display_name ?? q).split(',')[0], box: { south: lat - dLat, north: lat + dLat, west: lng - dLng, east: lng + dLng } };
  remember(key, found, storage);
  return found;
}

/**
 * OpenStreetMap and Google together. Google's answer is kept on the device only when it found something, so a
 * miss (or the day's search budget running out) is asked again next time. Throws only when OpenStreetMap failed
 * and Google found nothing.
 */
async function withGoogle(
  osm: () => Promise<OtherShop[]>, google: () => Promise<GooglePlace[]>, googleKey: string, anyFood: boolean, storage: Storage | undefined,
): Promise<OtherShop[]> {
  const fromCache = cached<GooglePlace[]>(googleKey, storage);
  const [o, g] = await Promise.allSettled([osm(), fromCache ? Promise.resolve(fromCache) : google()]);
  const gPlaces = g.status === 'fulfilled' ? g.value : [];
  if (!fromCache && gPlaces.length) remember(googleKey, gPlaces, storage);
  if (o.status === 'rejected' && !gPlaces.length) throw o.reason;
  return mergeFound(o.status === 'fulfilled' ? o.value : [], fromGoogle(gPlaces, { anyFood }));
}

/** Food places named like what he typed, around a point (his location or the map's middle). Throws on a network error. */
export async function findShopsByName(
  name: string, at: LatLng, fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
  google: (q: string, at: LatLng) => Promise<GooglePlace[]> = fetchGooglePlacesByName,
): Promise<OtherShop[]> {
  const query = nameQuery(name, at);
  return withGoogle(async () => {
    const hit = cached<OtherShop[]>(`named:${query}`, storage);
    if (hit) return hit;
    const places = parseOverpass(await overpass(query, fetchFn) as Parameters<typeof parseOverpass>[0], { anyFood: true });
    remember(`named:${query}`, places, storage);
    return places;
  }, () => google(name, at), `gnamed:${name.trim().toLowerCase()}:${at.lat.toFixed(1)},${at.lng.toFixed(1)}`, true, storage);
}

/** Sandwich places inside the area's bounding box, from OpenStreetMap and Google. Throws on a network or server error. */
export async function fetchSandwichPlaces(
  boundary: AreaBoundary, fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
  google: (box: Bbox) => Promise<GooglePlace[]> = fetchGooglePlaces,
): Promise<OtherShop[]> {
  const box = geometryBbox(boundary.geometry);
  const query = overpassQuery(box);
  const r = (x: number) => x.toFixed(3);
  return withGoogle(async () => {
    const hit = cached<OtherShop[]>(`shops:${query}`, storage);
    if (hit) return hit;
    const places = parseOverpass(await overpass(query, fetchFn) as Parameters<typeof parseOverpass>[0]);
    remember(`shops:${query}`, places, storage);
    return places;
  }, () => google(box), `google:${r(box.south)},${r(box.west)},${r(box.north)},${r(box.east)}`, false, storage);
}

/** Bound the entire request (including the body) and stop work on timeout or trip change. */
export async function withTimeout<T>(request: (signal: AbortSignal) => Promise<T>, ms: number, what: string, parent?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort(parent?.reason);
  if (parent?.aborted) throw parent.reason;
  parent?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new Error(`${what} took too long`)), ms);
  const { signal } = controller;
  try {
    // A custom fetch implementation may ignore the signal.
    const aborted = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    return await Promise.race([request(signal), aborted]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', cancel);
  }
}

/**
 * Sandwich places along a route: one OpenStreetMap request for all of the route's boxes, and Google for each box,
 * all at once, each with a time limit. Answers are cached on the device like the other searches. `failed` is true
 * when nothing could be searched (OpenStreetMap failed and Google found nothing).
 */
export async function fetchSandwichPlacesAlong(
  boxes: Bbox[],
  { signal: trip, fetchFn = fetch, storage = defaultStorage(), ms = 20000, onPartial,
    google = (b, signal) => fetchGooglePlaces(b, undefined, fetchFn, signal) }: {
    signal?: AbortSignal; fetchFn?: typeof fetch; storage?: Storage; ms?: number;
    google?: (box: Bbox, signal: AbortSignal) => Promise<GooglePlace[]>;
    onPartial?: (places: OtherShop[]) => void;
  } = {},
): Promise<{ places: OtherShop[]; failed: boolean; incomplete?: boolean }> {
  const query = overpassQueryBoxes(boxes);
  const r = (x: number) => x.toFixed(3);
  let osmPlaces: OtherShop[] = [];
  const parts: GooglePlace[][] = [];
  const merged = () => mergeFound(osmPlaces, fromGoogle(parts.flat()));
  // At most one early update, only if another source is still outstanding a second after results arrive.
  // Keep Google parts in route order so the final deduplication doesn't depend on response order.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (onPartial && timer === undefined) timer = setTimeout(() => {
      if (!trip?.aborted) onPartial(merged());
    }, 1000);
  };
  const osm = (async () => {
    const key = `shops:${query}`;
    const hit = cached<OtherShop[]>(key, storage);
    if (hit) osmPlaces = hit;
    else {
      const json = await withTimeout((signal) => overpass(query, fetchFn, signal), ms, 'the map servers', trip);
      osmPlaces = parseOverpass(json as Parameters<typeof parseOverpass>[0]);
      remember(key, osmPlaces, storage);
    }
    if (osmPlaces.length) schedule();
  })();
  const fromG = boxes.map(async (b, i) => {
    const key = `google:${r(b.south)},${r(b.west)},${r(b.north)},${r(b.east)}`;
    const hit = cached<GooglePlace[]>(key, storage);
    parts[i] = hit ?? await withTimeout((signal) => google(b, signal), ms, 'the map servers', trip);
    if (parts[i].length) {
      if (!hit) remember(key, parts[i], storage);
      schedule();
    }
  });
  const [o, ...g] = await Promise.allSettled([osm, ...fromG]);
  clearTimeout(timer);
  if (trip?.aborted) throw trip.reason;
  const failed = o.status === 'rejected' && !parts.some((p) => p.length);
  const incomplete = o.status === 'rejected' || g.some((x) => x.status === 'rejected');
  return { places: merged(), failed, ...(!failed && incomplete ? { incomplete: true } : {}) };
}

/** Run an Overpass query on the first server that answers with data. Throws if none do. */
export async function overpass(query: string, fetchFn: typeof fetch = fetch, parent?: AbortSignal): Promise<{ elements: unknown[] }> {
  const problems: string[] = [];
  for (const url of OVERPASS_URLS) {
    try {
      const { res, text } = await withTimeout(async (signal) => {
        const res = await fetchFn(url, {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({ data: query }).toString(),
        });
        return { res, text: await res.text() };
      }, 15000, 'the map server', parent);
      let json: { elements?: unknown[]; remark?: string } | null = null;
      try { json = JSON.parse(text); } catch { /* an HTML or XML error page */ }
      if (!res.ok || !json || !Array.isArray(json.elements) || /error/i.test(json.remark ?? '')) {
        problems.push(res.status === 429 ? 'busy' : !res.ok ? `error ${res.status}` : 'sent an error page');
        continue;
      }
      return json as { elements: unknown[] };
    } catch {
      if (parent?.aborted) throw parent.reason;
      problems.push('unreachable');
    }
  }
  throw new Error(`the map servers didn't answer (${[...new Set(problems)].join(', ')}). Try again in a minute.`);
}

/** Hours, phone and website for a shop, from the OpenStreetMap place at its pin. Null if OSM doesn't have it. */
export async function fetchPlaceDetails(
  shop: Pick<Shop, 'name' | 'lat' | 'lng'>, fetchFn: typeof fetch = fetch, storage: Storage | undefined = defaultStorage(),
): Promise<PlaceDetails | null> {
  if (shop.lat == null || shop.lng == null) return null;
  const at = { lat: shop.lat, lng: shop.lng };
  const key = `place:${shop.name}:${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
  const hit = cached<PlaceDetails | 'none'>(key, storage);
  if (hit) return hit === 'none' ? null : hit;
  const json = await overpass(placeQuery(at), fetchFn);
  const found = pickPlace(json.elements as OverpassPlace[], shop.name, at);
  remember(key, found ?? 'none', storage);
  return found;
}
