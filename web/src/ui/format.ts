import { distanceKm } from '../domain/logic';
import type { LatLng, Shop } from '../domain/types';

/** Drive thumbnail URL. Isolated here because it's an unofficial URL format (design risk). */
export function photoUrl(id: string, width = 800): string {
  // Photos in a member's own log are kept by the Cloudflare Worker; the owner's are in Google Drive.
  if (id.startsWith('cf-')) return `/api/photo/${encodeURIComponent(id)}`;
  return id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${width}` : '';
}

/** The one spot of color in a neutral UI: grey for weak, then mustard to tomato red as scores climb. Unscored is white. */
export const SCORE_RAMP = ['#d6d3cc', '#f2c14e', '#d9661c', '#c93a1c', '#9e1f14'];
export const UNSCORED = '#ffffff';

export function scoreColor(score: number | null): string {
  if (score == null) return UNSCORED;
  if (score <= 4) return SCORE_RAMP[0];
  if (score <= 6) return SCORE_RAMP[1];
  if (score <= 7) return SCORE_RAMP[2];
  if (score <= 8) return SCORE_RAMP[3];
  return SCORE_RAMP[4];
}

/** Map pins: his visits in shades of green (darker = higher score), want-to-trys in yellow. */
export const PIN_GREENS = ['#d4ecc8', '#a3d98b', '#5fbf57', '#2a9440', '#11592a'];
export const PIN_UNSCORED = '#e8efe4';
export const WISH_YELLOW = '#ffd23f';
export const WISH_EDGE = '#8a6500';
export function pinColor(score: number | null): string {
  if (score == null) return PIN_UNSCORED;
  if (score <= 4) return PIN_GREENS[0];
  if (score <= 6) return PIN_GREENS[1];
  if (score <= 7) return PIN_GREENS[2];
  if (score <= 8) return PIN_GREENS[3];
  return PIN_GREENS[4];
}

/** Text color that stays readable on a scoreColor background. */
export function scoreTextColor(score: number | null): string {
  return score != null && score >= 7 ? '#fff' : '#1a1a1a';
}

export function formatDate(d: string | null): string {
  if (!d) return 'Undated';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatKm(km: number | null): string {
  if (km == null) return '';
  const mi = km * 0.621371;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`;
}

/** "2.3 mi away" from his location to a shop, or '' when either spot is unknown. */
export function awayFrom(me: LatLng | null | undefined, shop: Shop | null | undefined): string {
  if (!me || shop?.lat == null || shop.lng == null) return '';
  return `${formatKm(distanceKm(me, { lat: shop.lat, lng: shop.lng }))} away`;
}

export function directionsUrl(shop: Shop): string {
  const q = shop.address || `${shop.name} ${shop.geography}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.name}, ${q}`)}`;
}

/** Google Maps turn-by-turn directions to the shop. */
export function directionsTo(shop: Shop): string {
  const dest = shop.lat != null && shop.lng != null && !shop.address ? `${shop.lat},${shop.lng}` : `${shop.name}, ${shop.address || shop.geography}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

/** Google's search page for a place, which shows its business panel (hours, reviews, photos). */
export function googleSearchUrl(o: { name: string; address?: string; city?: string }): string {
  const q = [o.name, o.address, o.city || (o.address ? '' : 'Chicago area')].filter(Boolean).join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

/** Google Maps at a place: by Google's own ID when it came from Google, otherwise by name and spot. */
export function googleMapsUrl(o: { id: string; name: string; address: string; lat: number; lng: number; source?: string }): string {
  const query = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.name} ${o.address}`.trim())}`;
  return o.source === 'google' ? `${query}&query_place_id=${encodeURIComponent(o.id.replace(/^google\//, ''))}` : `${query}%20${o.lat},${o.lng}`;
}
