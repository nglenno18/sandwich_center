import { distanceKm } from './logic';
import type { SandwichView, Shop } from './types';

/** One reason behind a predicted score, e.g. "Local shops" +0.4 from 30 sandwiches. */
export interface Reason {
  label: string;
  effect: number;
  n: number;
  avg: number; // his average score in this group
}

export interface Prediction {
  score: number; // 1–10, one decimal
  confidence: 'low' | 'medium' | 'high';
  reasons: Reason[]; // biggest first
  basis: number; // scored sandwiches used
  base: number; // his average across those sandwiches
  small: number; // combined effect of reasons too small to list
}

/** Minimum scored sandwiches at other shops before Claude guesses. */
export const MIN_BASIS = 3;

/** How many sandwiches a group needs before its average counts half. Small groups pull only a little. */
const SHRINK = 4;
const NEAR_KM = 2;
/** Area, city/suburb and nearby overlap, so together they count a bit less than their sum. */
const DAMP = 0.8;
/** His own scores at this shop are the best evidence there is: one sandwich closes half the gap, two close two thirds. */
const OWN_SHRINK = 1;
export const HERE_LABEL = 'Your sandwiches here';

interface Row { score: number; shop: Shop; bread: string; meat: string }

function effect(rows: Row[], base: number, keep: (r: Row) => boolean, label: string): Reason | null {
  const hit = rows.filter(keep);
  if (!hit.length) return null;
  const dev = hit.reduce((n, r) => n + (r.score - base), 0);
  return { label, effect: dev / (hit.length + SHRINK), n: hit.length, avg: base + dev / hit.length };
}

/**
 * The score Nolan would likely give a shop: his average at other shops, nudged by how he scores shops like it
 * (chain or local, same area, city or suburb, nearby shops) and, for a shop he has tried, by the breads and meats
 * he ordered there and, most of all, by the scores he gave there.
 * Each nudge is shrunk toward zero when it rests on few sandwiches; his own scores here are shrunk the least.
 */
export function predictShopScore(shop: Shop, views: SandwichView[]): Prediction | null {
  const rows: Row[] = views
    .filter((v) => v.score != null && v.shop && !v.sandwich.homemade && v.shop.shop_id !== shop.shop_id)
    .map((v) => ({ score: v.score!, shop: v.shop!, bread: v.sandwich.bread, meat: v.sandwich.meat }));
  if (rows.length < MIN_BASIS) return null;
  const base = rows.reduce((n, r) => n + r.score, 0) / rows.length;

  const reasons: Reason[] = [];
  const add = (r: Reason | null) => { if (r) reasons.push(r); };
  add(effect(rows, base, (r) => r.shop.chain === shop.chain, shop.chain === 'chain' ? 'Chains' : 'Local shops'));
  if (shop.geography) add(effect(rows, base, (r) => r.shop.geography === shop.geography, shop.geography));
  if (shop.area_type) add(effect(rows, base, (r) => r.shop.area_type === shop.area_type, shop.area_type === 'chicago' ? 'In the city' : 'Suburbs'));
  if (shop.lat != null && shop.lng != null) {
    const at = { lat: shop.lat, lng: shop.lng };
    add(effect(rows, base, (r) => r.shop.geography !== shop.geography && r.shop.lat != null && r.shop.lng != null
      && distanceKm(at, { lat: r.shop.lat, lng: r.shop.lng }) <= NEAR_KM, 'Shops nearby'));
  }
  // What he ordered here, for a shop he has tried.
  const own = views.filter((v) => v.shop?.shop_id === shop.shop_id);
  for (const key of ['bread', 'meat'] as const) {
    const values = [...new Set(own.map((v) => v.sandwich[key]).filter((x) => x && x !== 'Other'))];
    const parts = values.map((val) => effect(rows, base, (r) => r[key] === val, val)).filter(Boolean) as Reason[];
    if (parts.length) {
      const n = parts.reduce((m, p) => m + p.n, 0);
      add({ label: values.join(', '), effect: parts.reduce((m, p) => m + p.effect, 0) / parts.length, n, avg: parts.reduce((m, p) => m + p.avg * p.n, 0) / n });
    }
  }

  // Reasons as they count toward the score, after the overlap trim, so the lines add up.
  const counted = reasons.map((r) => ({ ...r, effect: r.effect * DAMP }));
  // His own scores here: not trimmed, since they don't overlap with anything.
  const mine = own.filter((v) => v.score != null && !v.sandwich.homemade);
  if (mine.length) {
    const dev = mine.reduce((n, v) => n + (v.score! - base), 0);
    counted.push({ label: HERE_LABEL, effect: dev / (mine.length + OWN_SHRINK), n: mine.length, avg: base + dev / mine.length });
  }
  const total = counted.reduce((n, r) => n + r.effect, 0);
  const shown = counted.filter((r) => Math.abs(r.effect) >= 0.05);
  const score = Math.round(Math.min(10, Math.max(1, base + total)) * 10) / 10;
  const evidence = counted.filter((r) => r.label !== 'Local shops' && r.label !== 'Chains')
    .reduce((n, r) => n + (r.label === HERE_LABEL ? r.n * 4 : r.n), 0);
  return {
    score,
    confidence: evidence >= 12 ? 'high' : evidence >= 4 ? 'medium' : 'low',
    reasons: shown.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)),
    basis: rows.length,
    base,
    small: total - shown.reduce((n, r) => n + r.effect, 0),
  };
}
