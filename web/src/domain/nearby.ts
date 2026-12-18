import { otherShopsInArea, type AreaBoundary, type AreaGeometry, type Bbox, type OtherShop, type Ring } from './area';
import { distanceKm } from './logic';
import type { LatLng, Shop } from './types';

/** "Find something new": local sandwich places around him that aren't on either of his lists yet. */

export const RADII_MI = [1, 2, 5, 10] as const;
export type RadiusMi = (typeof RADII_MI)[number];
export const MI_TO_KM = 1.609344;

export interface NewPlace extends OtherShop {
  km: number;
}

/**
 * Snap the search center to a ~400 m grid, so small GPS wobble reuses the cached answer
 * instead of asking the map servers again.
 */
export function snapCenter(p: LatLng): LatLng {
  const r = (x: number) => Math.round(x * 250) / 250;
  return { lat: r(p.lat), lng: r(p.lng) };
}

export function circleGeometry(center: LatLng, km: number, steps = 48): AreaGeometry {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const ring: Ring = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/**
 * The search circle around him, in the shape the Overpass lookup expects. A little wider than the radius,
 * since the snapped center can be up to ~300 m off; newPlacesNear trims to the true radius.
 */
export function searchArea(me: LatLng, miles: number): AreaBoundary {
  return { geometry: circleGeometry(snapCenter(me), miles * MI_TO_KM + 0.3), approximate: true, source: '' };
}

/** Places within the radius that he hasn't eaten at or saved, nearest first. */
export function newPlacesNear(found: OtherShop[], me: LatLng, miles: number, known: Shop[]): NewPlace[] {
  const km = miles * MI_TO_KM;
  return otherShopsInArea(found.filter((o) => !o.chain), circleGeometry(me, km), known) // locals only
    .map((o) => ({ ...o, km: distanceKm(me, o) }))
    .filter((o) => o.km <= km)
    .sort((a, b) => a.km - b.km || a.name.localeCompare(b.name));
}

/** Places he looked up by name that aren't on his lists yet, nearest first. */
export function namedPlaces(found: OtherShop[], from: LatLng, known: Shop[]): NewPlace[] {
  return otherShopsInArea(found, circleGeometry(from, 45), known)
    .map((o) => ({ ...o, km: distanceKm(from, o) }))
    .sort((a, b) => a.km - b.km || a.name.localeCompare(b.name));
}

/** The map's visible rectangle as a search area ("Search this area"). */
export function boxGeometry(b: Bbox): AreaGeometry {
  return { type: 'Polygon', coordinates: [[[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north], [b.west, b.south]]] };
}

export function boxCenter(b: Bbox): LatLng {
  return { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 };
}

const inBox = (b: Bbox, p: LatLng) => p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;

/** Local places in the map view that he hasn't eaten at or saved, nearest to him (or to the view's middle) first. */
export function newPlacesInBox(found: OtherShop[], box: Bbox, from: LatLng | null, known: Shop[]): NewPlace[] {
  const origin = from ?? boxCenter(box);
  return otherShopsInArea(found.filter((o) => !o.chain), boxGeometry(box), known)
    .map((o) => ({ ...o, km: distanceKm(origin, o) }))
    .sort((a, b) => a.km - b.km || a.name.localeCompare(b.name));
}

/** His want-to-try shops in the map view. */
export function wishlistInBox(shops: Shop[], box: Bbox, from: LatLng | null): { shop: Shop; km: number }[] {
  const origin = from ?? boxCenter(box);
  return shops
    .filter((s) => s.status === 'wishlist' && s.lat != null && s.lng != null && inBox(box, { lat: s.lat, lng: s.lng }))
    .map((shop) => ({ shop, km: distanceKm(origin, { lat: shop.lat!, lng: shop.lng! }) }))
    .sort((a, b) => a.km - b.km);
}

/** A random pick, never the same one twice in a row when there is a choice. */
export function pickOne<T extends { id: string }>(places: T[], lastId: string | null, rand: () => number = Math.random): T | null {
  const pool = places.length > 1 ? places.filter((p) => p.id !== lastId) : places;
  return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
}

/** His want-to-try shops inside the search circle, nearest first. */
export function wishlistNear(shops: Shop[], me: LatLng, miles: number): { shop: Shop; km: number }[] {
  const km = miles * MI_TO_KM;
  return shops
    .filter((s) => s.status === 'wishlist' && s.lat != null && s.lng != null)
    .map((shop) => ({ shop, km: distanceKm(me, { lat: shop.lat!, lng: shop.lng! }) }))
    .filter((s) => s.km <= km)
    .sort((a, b) => a.km - b.km);
}

/** Radii tried, smallest first, for the map's opening view around him. */
export const HOME_RADII_KM = [4, 6, 10, 20, 50];
/** How many of his visits the opening view should take in before it stops widening. */
export const HOME_MIN_VISITS = 10;

/**
 * How far around him the map should open: the smallest radius that takes in enough of his visits,
 * so a dense neighborhood opens close up and a sparse one widens. Null when even the widest doesn't.
 */
export function homeRadiusKm(me: LatLng, visits: LatLng[], minCount = HOME_MIN_VISITS): number | null {
  const need = Math.min(minCount, visits.length);
  if (!need) return null;
  const dists = visits.map((p) => distanceKm(me, p)).sort((a, b) => a - b);
  return HOME_RADII_KM.find((r) => dists[need - 1] <= r) ?? null;
}
