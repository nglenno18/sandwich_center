import { otherShopsInArea, type AreaBoundary, type AreaGeometry, type OtherShop, type Ring } from './area';
import { distanceKm } from './logic';
import type { LatLng, Shop } from './types';

/** "Find something new": local sandwich places around him that aren't on either of his lists yet. */

export const RADII_MI = [1, 2, 5] as const;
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
