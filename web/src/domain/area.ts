import { longerWait } from './pickup';
import { distanceKm } from './logic';
import type { LatLng, Shop } from './types';
import type { GooglePlace } from './api-types';

/** GeoJSON shapes we draw. Positions are [lng, lat], as in GeoJSON. */
export type Ring = [number, number][];
export type AreaGeometry =
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] };

export interface AreaBoundary {
  geometry: AreaGeometry;
  /** true when no real boundary was found and we drew a circle around the shops instead. */
  approximate: boolean;
  source: string;
}

export interface Bbox { south: number; west: number; north: number; east: number }

export interface OtherShop {
  venue?: string; // Primary venue type, separate from cuisine.
  id: string; // e.g. node/123
  name: string;
  lat: number;
  lng: number;
  kind: string; // short description such as "Deli" or "Sandwiches"
  address: string;
  website: string;
  chain?: boolean; // a chain (brand tag or a known chain name), kept apart from local shops
  hours?: string; // OpenStreetMap opening_hours, as written there
  phone?: string;
  cuisine?: string; // e.g. "sandwich;deli"
  city?: string; // e.g. "Downers Grove", for the Google search link
  source?: 'google'; // found on Google Places rather than OpenStreetMap
}

const polygons = (g: AreaGeometry): Ring[][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

export function geometryBbox(g: AreaGeometry): Bbox {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const poly of polygons(g)) for (const ring of poly) for (const [lng, lat] of ring) {
    south = Math.min(south, lat); north = Math.max(north, lat);
    west = Math.min(west, lng); east = Math.max(east, lng);
  }
  return { south, west, north, east };
}

function inRing(p: LatLng, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > p.lat) !== (yj > p.lat) && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Even-odd rule over every ring, so holes are respected. */
export function pointInArea(p: LatLng, g: AreaGeometry): boolean {
  return polygons(g).some((poly) => poly.reduce((inside, ring) => (inRing(p, ring) ? !inside : inside), false));
}

/**
 * A circle that covers the given shops, for areas with no boundary on the map
 * (or none we could fetch). At least 1 km across so a single shop still gets a shaded area.
 */
export function circleAround(points: LatLng[], fallbackCenter: LatLng = { lat: 41.88, lng: -87.75 }): AreaGeometry {
  const center = points.length
    ? { lat: points.reduce((n, p) => n + p.lat, 0) / points.length, lng: points.reduce((n, p) => n + p.lng, 0) / points.length }
    : fallbackCenter;
  const km = Math.max(1, ...points.map((p) => distanceKm(center, p) + 0.6));
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const ring: Ring = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** Free-text search for an area's boundary, scoped to Chicago for city neighborhoods. */
export function areaQuery(area: string, areaType: Shop['area_type']): string {
  return areaType === 'suburb' ? `${area}, Illinois` : `${area}, Chicago, Illinois`;
}

interface NominatimResult { geojson?: { type: string; coordinates: unknown }; display_name?: string }

/**
 * Pick the first search result with a real outline that sits near the shops logged in that area
 * (so "Loop" doesn't land on a road somewhere else). Returns null when nothing fits.
 */
export function pickBoundary(results: NominatimResult[], shops: LatLng[]): AreaBoundary | null {
  for (const r of results) {
    const g = r.geojson;
    if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) continue;
    const geometry = g as AreaGeometry;
    if (shops.length) {
      const b = geometryBbox(geometry);
      const pad = 0.01; // about a kilometre
      const near = shops.some((p) => p.lat >= b.south - pad && p.lat <= b.north + pad && p.lng >= b.west - pad && p.lng <= b.east + pad);
      if (!near) continue;
    }
    return { geometry, approximate: false, source: r.display_name ?? '' };
  }
  return null;
}

/** Words in a name that mark a sandwich place. */
const SANDWICH_WORDS = 'sandwich|subs|sub shop|submarine|deli|panin|hoagie|banh mi|grinder|hero|po.?boy|torta|cheesesteak|philly|salumeria|italian market|italian foods';

/**
 * Chains to leave out even when OpenStreetMap has no brand tag on them. Only local shops are suggested;
 * anything tagged with a brand is treated as a chain too.
 */
export const CHAIN_NAMES = /jimmy john|potbelly|pot belly|jersey mike|firehouse sub|subway|portillo|which wich|jason.?s deli|cheba hut|penn station|quizno|erbert|primo hoagies|capriotti|panera|corner bakery|au bon pain|mcalister|schlotzsky|blimpie|cousins sub|jimmy.?s pizza|arby|honey ?baked|mr\.? ?submarine|\bjewel\b|mariano|whole foods|trader joe|meijer|costco|walmart|\btarget\b|\baldi\b|7-eleven/i;

/** Places whose name matches a shop flagged as a chain are marked as chains too. */
export function markChains<T extends OtherShop>(found: T[], flagged: string[]): T[] {
  if (!flagged.length) return found;
  const keys = flagged.map(normalizeName).filter(Boolean);
  return found.map((o) => (o.chain || !keys.some((k) => sameName(k, normalizeName(o.name))) ? o : { ...o, chain: true }));
}

/** Overpass QL for sandwich places inside a box: delis, sandwich cuisines, and places with sandwich words in the name. */
export function overpassQuery(b: Bbox): string {
  return sandwichQuery(`(${b.south.toFixed(5)},${b.west.toFixed(5)},${b.north.toFixed(5)},${b.east.toFixed(5)})`);
}

/** The same sandwich places in several boxes at once (a route's pieces), in one request. */
export function overpassQueryBoxes(boxes: Bbox[]): string {
  return sandwichQuery(...boxes.map((b) => `(${b.south.toFixed(4)},${b.west.toFixed(4)},${b.north.toFixed(4)},${b.east.toFixed(4)})`));
}

function sandwichQuery(...boxes: string[]): string {
  const clauses = boxes.map((box) => `
  nwr["cuisine"~"sandwich|sub|deli|panini|hoagie|banh_mi|cheesesteak",i]${box};
  nwr["shop"="deli"]${box};
  nwr["amenity"~"^(fast_food|cafe|restaurant)$"]["name"~"${SANDWICH_WORDS}",i]${box};
  nwr["shop"~"^(butcher|convenience|supermarket|greengrocer|food|bakery)$"]["name"~"deli|salumeria|italian market|italian foods|sandwich|subs",i]${box};`).join('');
  return `[out:json][timeout:25];
(${clauses}
);
out center tags;`;
}

/** Food places whose name contains the text he typed, within about 25 miles of a point. */
export function nameQuery(name: string, at: { lat: number; lng: number }, km = 40): string {
  const re = name.trim().replace(/[\\^$.*+?()[\]{}|"]/g, '.').replace(/\s+/g, '.*');
  const around = `(around:${Math.round(km * 1000)},${at.lat.toFixed(5)},${at.lng.toFixed(5)})`;
  return `[out:json][timeout:25];
(
  nwr["name"~"${re}",i]["amenity"~"^(fast_food|cafe|restaurant|bar|pub|food_court)$"]${around};
  nwr["name"~"${re}",i]["shop"]${around};
);
out center tags 40;`;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function describe(tags: Record<string, string>): string {
  if (tags.shop === 'deli') return 'Deli';
  const c = (tags.cuisine ?? '').toLowerCase();
  if (/banh_mi/.test(c)) return 'Bánh mì';
  if (/sandwich|sub|hoagie|panini/.test(c)) return 'Sandwiches';
  if (/deli/.test(c)) return 'Deli';
  if (/cheesesteak/.test(c)) return 'Cheesesteaks';
  if (/deli|salumeria|italian (market|foods)/i.test(tags.name ?? '')) return 'Deli';
  return tags.amenity === 'cafe' ? 'Café' : tags.amenity === 'restaurant' ? 'Restaurant' : 'Sandwiches';
}

/** Sandwich words in a name, matched as whole words so "Delight" or "Suburban" don't count. */
const NAME_WORDS = /\b(sandwich(es)?|subs?|submarine|deli|delicatessen|panin[io]|hoagies?|banh mi|bánh mì|grinders?|hero(es)?|po'? ?boys?|tortas?|cheesesteaks?|philly|salumeria|italian (market|foods|grocery|specialties))\b/i;
const SANDWICH_CUISINE = /^(sandwich|sub|subs|deli|delicatessen|panini|hoagie|banh_mi|cheesesteak)$/;
const SPECIFIC_CUISINE = /^(deli|delicatessen|banh_mi|hoagie|sub|subs|cheesesteak)$/;
/** He doesn't want Italian beef stands: out unless they're really a deli. */
const BEEF_CUISINE = /^(italian_beef|beef_sandwich)$/;
/** Burger joints, hot dog stands and other fast food: out, unless they're also tagged as a deli or sandwich-specific place. */
const NOT_SANDWICH = /^(burger|hot_dog|pizza|chicken|fried_chicken|wings|chicken_wings|ice_cream|frozen_yogurt|donut|tacos?|mexican|chinese|fish_and_chips|kebab|bbq|breakfast|diner)$/;

/**
 * Whether a place is really about deli sandwiches, not just a café or diner that lists "sandwich" among
 * its cuisines: a deli shop, a sandwich word in its name, or (for anything but a café) sandwiches as its
 * main cuisine, or a cuisine only sandwich places have.
 */
export function isSandwichPlace(tags: Record<string, string>): boolean {
  if (tags.shop === 'deli') return true;
  const cuisines = (tags.cuisine ?? '').toLowerCase().split(/[;,]/).map((c) => c.trim()).filter(Boolean);
  const deli = cuisines.some((c) => c === 'deli' || c === 'delicatessen') || /\b(deli|delicatessen)\b/i.test(tags.name ?? '');
  if ((cuisines.some((c) => BEEF_CUISINE.test(c)) || /\bbeef\b/i.test(tags.name ?? '')) && !deli) return false;
  // A burger or hot dog joint stays out even with "beef" or "sub" in its name, unless it's tagged deli or sandwich-specific.
  if (cuisines.length && NOT_SANDWICH.test(cuisines[0]) && !cuisines.some((c) => SPECIFIC_CUISINE.test(c))) return false;
  if (/\b(burgers?|hot ?dogs?|dog house|pizza|wings|chicken|tacos?)\b/i.test(tags.name ?? '') && !/\b(deli|delicatessen|sandwich(es)?|subs?|hoagies?)\b/i.test(tags.name ?? '')
    && !cuisines.some((c) => SPECIFIC_CUISINE.test(c))) return false;
  if (NAME_WORDS.test(tags.name ?? '')) return true;
  if (!cuisines.length || tags.amenity === 'cafe' || cuisines.includes('coffee_shop')) return false;
  return SANDWICH_CUISINE.test(cuisines[0]) || cuisines.some((c) => SPECIFIC_CUISINE.test(c));
}

/** Shops from an Overpass answer. With anyFood, a place he searched for by name is kept even if it isn't sandwich-y. */
export function parseOverpass(json: { elements?: OverpassElement[] }, opts: { anyFood?: boolean } = {}): OtherShop[] {
  const out: OtherShop[] = [];
  for (const e of json.elements ?? []) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    const tags = e.tags ?? {};
    if (lat == null || lng == null || !tags.name) continue;
    const chain = !!(tags.brand || tags['brand:wikidata'] || CHAIN_NAMES.test(tags.name));
    if (!chain && !opts.anyFood && !isSandwichPlace(tags)) continue;
    const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
    out.push({
      id: `${e.type}/${e.id}`, name: tags.name, lat, lng, venue: tags.amenity === 'fast_food' && tags.cuisine === 'sandwich' ? 'sandwich_shop' : tags.amenity || tags.shop, kind: describe(tags),
      address: street, website: tags.website ?? tags['contact:website'] ?? '',
      ...(chain ? { chain: true } : {}),
      ...(tags.opening_hours ? { hours: tags.opening_hours } : {}),
      ...(tags.phone ?? tags['contact:phone'] ? { phone: tags.phone ?? tags['contact:phone'] } : {}),
      ...(tags.cuisine ? { cuisine: tags.cuisine } : {}),
      ...(tags['addr:city'] ? { city: tags['addr:city'] } : {}),
    });
  }
  return out;
}

/** Google place types as the OpenStreetMap cuisines the sandwich filter already knows. */
const GOOGLE_CUISINE: Record<string, string> = {
  sandwich_shop: 'sandwich', deli: 'deli', hamburger_restaurant: 'burger', pizza_restaurant: 'pizza', chicken_restaurant: 'chicken',
  chicken_wings_restaurant: 'wings', mexican_restaurant: 'mexican', ice_cream_shop: 'ice_cream', donut_shop: 'donut',
  breakfast_restaurant: 'breakfast', brunch_restaurant: 'breakfast', diner: 'diner', chinese_restaurant: 'chinese', barbecue_restaurant: 'bbq',
  hot_dog_restaurant: 'hot_dog', hot_dog_stand: 'hot_dog', taco_restaurant: 'tacos', fish_and_chips_restaurant: 'fish_and_chips',
};
const NOT_A_SHOP = /^(grocery_store|supermarket|convenience_store|gas_station|liquor_store|lodging|hotel)$/;

/** "123 Main St, Downers Grove, IL 60515, USA" → street and town. */
export function splitAddress(full: string): { address: string; city: string } {
  const parts = full.split(',').map((p) => p.trim());
  if (parts.length < 3) return { address: parts.length === 2 ? '' : full, city: parts.length === 2 ? parts[0] : '' };
  return { address: parts[0], city: parts[1] };
}

/**
 * Shops from the Google Places search, through the same sandwich filter as OpenStreetMap places: Google's
 * main type stands in for the cuisine, and its other sandwich or deli types count after it. With anyFood
 * (a search by name), every place is kept.
 */
export function fromGoogle(places: GooglePlace[], opts: { anyFood?: boolean } = {}): OtherShop[] {
  const out: OtherShop[] = [];
  for (const p of places ?? []) {
    if (!p?.name || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    const types = p.types ?? [];
    const cuisines = [GOOGLE_CUISINE[p.type], ...types.filter((t) => t !== p.type && (t === 'sandwich_shop' || t === 'deli')).map((t) => GOOGLE_CUISINE[t])]
      .filter(Boolean);
    const tags: Record<string, string> = { name: p.name, ...(cuisines.length ? { cuisine: cuisines.join(';') } : {}) };
    if (p.type === 'deli') tags.shop = 'deli';
    if (p.type === 'cafe' || p.type === 'coffee_shop') tags.amenity = 'cafe';
    const chain = CHAIN_NAMES.test(p.name);
    if (!opts.anyFood && !chain && (NOT_A_SHOP.test(p.type) ? !NAME_WORDS.test(p.name) : !isSandwichPlace(tags))) continue;
    const { address, city } = splitAddress(p.address ?? '');
    out.push({
      id: `google/${p.id}`, name: p.name, lat: p.lat, lng: p.lng, venue: p.type, kind: p.label || describe(tags), address, website: '',
      ...(city ? { city } : {}), ...(chain ? { chain: true } : {}), ...(tags.cuisine ? { cuisine: tags.cuisine } : {}), source: 'google' as const,
    });
  }
  return out;
}

/**
 * OpenStreetMap and Google answers as one list: a Google place that OpenStreetMap already has (same name within
 * 150 m) is dropped, since the OpenStreetMap one carries hours and a website; Google's town fills in its city.
 */
export function mergeFound(osm: OtherShop[], google: OtherShop[]): OtherShop[] {
  const merged = osm.map((o) => ({ ...o }));
  if (!google.length) return merged;
  const ids = new Set(merged.map((o) => o.id));
  const candidates = merged.filter((o) => o.source !== 'google').map((shop) => ({ shop, name: normalizeName(shop.name) }));
  for (const g of google) {
    const name = normalizeName(g.name);
    const twin = candidates.find((c) => sameName(c.name, name) && distanceKm(c.shop, g) < 0.15)?.shop;
    if (twin) {
      if (!twin.city && g.city) twin.city = g.city;
      if (g.venue && (!twin.venue || longerWait(g))) twin.venue = g.venue;
      continue;
    }
    if (ids.has(g.id)) continue;
    ids.add(g.id);
    if (g.source !== 'google') candidates.push({ shop: g, name });
    merged.push(g);
  }
  return merged;
}

const STOP = new Set(['the', 'and', 'of', 'co', 'inc', 'llc', 'shop', 'cafe', 'deli']);

/** Lowercase, no accents or punctuation, no filler words; "Rosie's Sidekick Sandwich Shop" → "rosie sidekick sandwich". */
export function normalizeName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/'s\b/g, '').replace(/[^a-z0-9]+/g, ' ')
    .split(' ').filter((w) => w && !STOP.has(w)).join(' ');
}

export function sameName(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 5 && ` ${long} `.includes(` ${short} `);
}

/**
 * Places in the area that aren't already logged or on the wishlist: drop anything outside the outline,
 * anything sharing a name with one of his shops (any location, so other branches of a chain he's tried go too),
 * and anything within 40 m of one of his shops. Duplicates (a node and a building for one place) collapse;
 * separate branches of one chain stay.
 */
export function otherShopsInArea(found: OtherShop[], area: AreaGeometry, known: Shop[]): OtherShop[] {
  const knownNames = known.map((s) => normalizeName(s.name));
  const knownPts = known.filter((s) => s.lat != null && s.lng != null).map((s) => ({ lat: s.lat!, lng: s.lng! }));
  const branches = new Map<string, OtherShop[]>();
  return found
    .filter((o) => {
      if (!pointInArea(o, area)) return false;
      const name = normalizeName(o.name);
      if (knownNames.some((k) => sameName(k, name))) return false;
      if (knownPts.some((p) => distanceKm(p, o) < 0.04)) return false;
      const matches = branches.get(name);
      if (matches?.some((k) => distanceKm(k, o) < 0.15)) return false;
      if (matches) matches.push(o);
      else branches.set(name, [o]);
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** How he writes some neighborhoods vs. the City of Chicago's names for them. */
const CITY_ALIASES: Record<string, string> = { lakeview: 'Lake View', boystown: 'Boystown', 'the loop': 'Loop' };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The City of Chicago neighborhood name that matches an area label, if any. */
export function matchCityNeighborhood(area: string, names: string[]): string | null {
  const alias = CITY_ALIASES[squash(area)];
  if (alias && names.includes(alias)) return alias;
  const want = squash(area).replace(/ /g, '');
  return names.find((n) => squash(n).replace(/ /g, '') === want) ?? null;
}
