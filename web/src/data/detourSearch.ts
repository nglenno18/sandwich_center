import { distanceKm } from '../domain/logic';
import type { Shop } from '../domain/types';
import { withTimeout } from './osm';
import type { FoundPoint } from './route';

export interface DetourSuggestion extends FoundPoint {
  id: string;
  detail: string;
  source: 'saved' | 'photon';
}

const LIMIT = 8;
const valid = (n: unknown, bound: number): n is number => typeof n === 'number' && Math.abs(n) <= bound;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function savedSuggestions(query: string, shops: Shop[]): DetourSuggestion[] {
  const q = fold(query);
  if (!q) return [];
  const terms = q.split(' ');
  const matches: { rank: number; point: DetourSuggestion }[] = [];
  for (const { shop_id, name, lat, lng, address, geography, area_type } of shops) {
    if (!valid(lat, 90) || !valid(lng, 180) || !name.trim()) continue;
    // A saved address may already contain the suburb, or only a street and a neighborhood.
    const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
    for (const area of [geography.trim(), area_type === 'chicago' ? 'Chicago' : '']) {
      if (area && !parts.some((s) => fold(s) === fold(area))) parts.push(area);
    }
    const detail = parts.join(', ');
    const business = fold(name), location = fold(detail);
    if (!terms.every((term) => business.includes(term) || location.includes(term))) continue;
    const rank = business === q ? 0 : business.startsWith(q) ? 1 : location.startsWith(q) ? 2 : 3;
    matches.push({ rank, point: { id: `saved:${shop_id}`, source: 'saved', name, detail, lat, lng } });
  }
  return matches.sort((a, b) => a.rank - b.rank).slice(0, LIMIT).map((m) => m.point);
}

interface PhotonFeature {
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
}

function fromPhoton(feature: PhotonFeature): DetourSuggestion | null {
  const geometry = feature?.geometry, p = feature?.properties;
  if (!p || geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) return null;
  const [lng, lat] = geometry.coordinates;
  if (!valid(lat, 90) || !valid(lng, 180)) return null;

  const text = (key: string) => typeof p[key] === 'string' ? p[key].trim() : '';
  const street = [text('housenumber'), text('street')].filter(Boolean).join(' ');
  const town = text('city') || text('district') || text('locality') || text('county');
  const region = [text('state'), text('postcode')].filter(Boolean).join(' ');
  const label = text('name');
  const name = label && label !== text('street') && label !== text('housenumber') ? label : street || town;
  if (!name) return null;
  const detail = [street, town, region].filter((s) => s && fold(s) !== fold(name)).join(', ');
  const id = text('osm_type') && Number.isSafeInteger(p.osm_id)
    ? `photon:${p.osm_type}:${p.osm_id}` : `photon:${lat},${lng}:${name}:${detail}`;
  return { id, name, detail, source: 'photon', lat, lng };
}

/** Photon supports search as you type. Bias toward Chicago without sending the user's location. */
export async function fetchSuggestions(query: string, signal: AbortSignal, fetchFn: typeof fetch = fetch): Promise<DetourSuggestion[]> {
  const q = query.trim();
  if (!q) return [];
  const url = new URL(import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io/api/');
  url.search = new URLSearchParams({ q, countrycode: 'US', lat: '41.88', lon: '-87.63', lang: 'en', limit: String(LIMIT) }).toString();
  return withTimeout(async (request) => {
    const res = await fetchFn(url.toString(), { signal: request, cache: 'no-store', credentials: 'omit' });
    if (!res.ok) throw new Error(`place suggestions failed (${res.status})`);
    const data = await res.json() as { features?: PhotonFeature[] };
    if (!Array.isArray(data?.features)) throw new Error('invalid place suggestions');
    return data.features.map(fromPhoton).filter((s) => s !== null);
  }, 6000, 'place suggestions', signal);
}

function samePlace(a: DetourSuggestion, b: DetourSuggestion): boolean {
  if (a.id === b.id) return true;
  if (fold(a.name) !== fold(b.name) || distanceKm(a, b) > 0.05) return false;
  // A nearby branch can have the same name. Compare just the street, allowing St vs Street.
  const streetA = fold(a.detail.split(',')[0]), streetB = fold(b.detail.split(',')[0]);
  if (!streetA || !streetB) return streetA === streetB && a.lat === b.lat && a.lng === b.lng;
  return streetA.startsWith(streetB) || streetB.startsWith(streetA);
}

export function mergeSuggestions(saved: DetourSuggestion[], remote: DetourSuggestion[], pending = false): DetourSuggestion[] {
  const matches: DetourSuggestion[] = [];
  // Keep the first rows stable under the pointer while waiting for the map.
  const ordered = pending ? saved.slice(0, 4) : [...saved.slice(0, 4), ...remote, ...saved.slice(4)];
  for (const point of ordered) {
    if (!matches.some((s) => samePlace(s, point))) matches.push(point);
    if (matches.length === LIMIT) break;
  }
  return matches;
}
