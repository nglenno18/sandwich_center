import { describe as describeKind, normalizeName, sameName } from './area';
import { distanceKm } from './logic';
import type { LatLng } from './types';

/** Listing details for a shop from OpenStreetMap: what Google shows under the name, minus reviews. */
export interface PlaceDetails {
  osm_id: string; // e.g. node/123
  kind: string; // Deli, Sandwiches, Italian beef…
  hours: string; // raw OSM opening_hours
  phone: string;
  website: string;
  address: string;
}

export interface OverpassPlace {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Named places within ~120 m of the shop's pin. */
export function placeQuery(p: LatLng, meters = 120): string {
  return `[out:json][timeout:15];nwr(around:${meters},${p.lat.toFixed(5)},${p.lng.toFixed(5)})["name"];out tags center 60;`;
}

/** The place that is this shop: a name match, nearest first. Null if nothing nearby has the same name. */
export function pickPlace(elements: OverpassPlace[], name: string, at: LatLng): PlaceDetails | null {
  const want = normalizeName(name);
  const hits = elements
    .map((e) => ({ e, tags: e.tags ?? {}, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon }))
    .filter((x) => x.tags.name && x.lat != null && x.lng != null)
    .filter((x) => { const n = normalizeName(x.tags.name); return sameName(want, n) || (want.length >= 3 && n === want); })
    .sort((a, b) => distanceKm(at, { lat: a.lat!, lng: a.lng! }) - distanceKm(at, { lat: b.lat!, lng: b.lng! }));
  const best = hits[0];
  if (!best) return null;
  const t = best.tags;
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  return {
    osm_id: `${best.e.type}/${best.e.id}`,
    kind: describeKind(t),
    hours: t.opening_hours ?? '',
    phone: t.phone ?? t['contact:phone'] ?? '',
    website: t.website ?? t['contact:website'] ?? t.url ?? '',
    address: [street, t['addr:city']].filter(Boolean).join(', '),
  };
}

const DAYS: Record<string, string> = { Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun', PH: 'Holidays' };

function time12(t: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return t;
  let h = Number(m[1]) % 24;
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return m[2] === '00' ? `${h} ${ap}` : `${h}:${m[2]} ${ap}`;
}

/**
 * OSM opening_hours as readable lines, e.g. "Mo-Fr 07:00-15:00; Sa off" → ["Mon–Fri: 7 AM – 3 PM", "Sat: Closed"].
 * Anything it can't read is shown as written.
 */
export function formatHours(raw: string): string[] {
  if (!raw.trim()) return [];
  if (raw.trim() === '24/7') return ['Open 24 hours'];
  return raw.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?)+)\s+(.+)$/.exec(part);
    if (!m) return part;
    const days = m[1].split(',').filter(Boolean).map((d) => d.split('-').map((x) => DAYS[x] ?? x).join('–')).join(', ');
    const rest = m[2].trim();
    if (/^(off|closed)$/i.test(rest)) return `${days}: Closed`;
    const times = rest.split(',').map((r) => {
      const t = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(r.trim());
      return t ? `${time12(t[1])} – ${time12(t[2])}` : r.trim();
    });
    return `${days}: ${times.join(', ')}`;
  });
}

/** "https://www.foo.com/menu" → "foo.com" for the link label. */
export function siteLabel(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
}

export function telHref(phone: string): string {
  return `tel:${phone.split(';')[0].replace(/[^\d+]/g, '')}`;
}
