import type { Shop } from '../domain/types';

/** Drive thumbnail URL. Isolated here because it's an unofficial URL format (design risk). */
export function photoUrl(id: string, width = 800): string {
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

export function directionsUrl(shop: Shop): string {
  const q = shop.address || `${shop.name} ${shop.geography}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.name}, ${q}`)}`;
}

/** Google Maps turn-by-turn directions to the shop. */
export function directionsTo(shop: Shop): string {
  const dest = shop.lat != null && shop.lng != null && !shop.address ? `${shop.lat},${shop.lng}` : `${shop.name}, ${shop.address || shop.geography}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}
