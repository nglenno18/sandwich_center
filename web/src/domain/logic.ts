import { rankMap } from './rank';
import { byTier } from './rescore';
import type { Dataset, LatLng, SandwichView, Shop, Visit } from './types';

/** Dated visits first (oldest → newest), then undated in doc order. */
export function compareDates(a: Visit, b: Visit): number {
  if (a.date && b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.source_order ?? 0) - (b.source_order ?? 0);
  if (a.date) return -1;
  if (b.date) return 1;
  return (a.source_order ?? Infinity) - (b.source_order ?? Infinity);
}

export function buildViews(data: Dataset): SandwichView[] {
  const shops = new Map(data.shops.map((s) => [s.shop_id, s]));
  const visitsBy = new Map<string, Visit[]>();
  for (const v of data.visits) {
    const list = visitsBy.get(v.sandwich_id) ?? [];
    list.push(v);
    visitsBy.set(v.sandwich_id, list);
  }
  return data.sandwiches.map((sandwich) => {
    const visits = (visitsBy.get(sandwich.sandwich_id) ?? []).sort(compareDates);
    // "Latest" = the newest dated visit if any, otherwise the last one in doc order.
    const dated = visits.filter((v) => v.date);
    const latest = dated.length ? dated[dated.length - 1] : visits[visits.length - 1] ?? null;
    const scored = [...visits].reverse().find((v) => v.overall != null) ?? null;
    return {
      sandwich,
      shop: sandwich.homemade ? null : shops.get(sandwich.shop_id) ?? null,
      visits,
      latest,
      score: (latest?.overall ?? scored?.overall) ?? null,
      date: dated.length ? dated[dated.length - 1].date : null,
    };
  });
}

/**
 * The average overall score across every scored visit, to one decimal, when a sandwich has at least two scored
 * visits. Shown as info only: the ranking always uses the latest visit's score.
 */
export function averageScore(visits: Visit[]): { avg: number; n: number } | null {
  const scores = visits.map((v) => v.overall).filter((x): x is number => x != null);
  if (scores.length < 2) return null;
  return { avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10, n: scores.length };
}

/** The visit whose score ranks a sandwich: the latest one with a score (same rule as buildViews). */
export function rankingVisit(visits: Visit[]): Visit | null {
  const sorted = [...visits].sort(compareDates);
  const dated = sorted.filter((v) => v.date);
  const latest = dated.length ? dated[dated.length - 1] : sorted[sorted.length - 1] ?? null;
  if (latest?.overall != null) return latest;
  return [...sorted].reverse().find((v) => v.overall != null) ?? null;
}

export interface Filters {
  text: string;
  bread: string[];
  meat: string[];
  shape: string[];
  prep: string[];
  geography: string[];
  chain: ('chain' | 'local')[];
  minScore: number | null;
  maxScore: number | null;
  homemade: 'exclude' | 'include' | 'only';
  showWishlist: boolean;
}

export function emptyFilters(): Filters {
  return {
    text: '', bread: [], meat: [], shape: [], prep: [], geography: [], chain: [],
    minScore: null, maxScore: null, homemade: 'exclude', showWishlist: true,
  };
}

export function activeFilterCount(f: Filters): number {
  return [f.bread, f.meat, f.shape, f.prep, f.geography, f.chain].filter((a) => a.length).length
    + (f.minScore != null || f.maxScore != null ? 1 : 0) + (f.homemade !== 'exclude' ? 1 : 0) + (f.showWishlist ? 0 : 1) + (f.text ? 1 : 0);
}

const inList = (list: string[], value: string) => list.length === 0 || list.includes(value);

export function applyFilters(views: SandwichView[], f: Filters): SandwichView[] {
  const text = f.text.trim().toLowerCase();
  return views.filter((v) => {
    const s = v.sandwich;
    if (f.homemade === 'exclude' && s.homemade) return false;
    if (f.homemade === 'only' && !s.homemade) return false;
    if (!inList(f.bread, s.bread) || !inList(f.meat, s.meat) || !inList(f.shape, s.shape) || !inList(f.prep, s.prep)) return false;
    if (f.geography.length && !(v.shop && f.geography.includes(v.shop.geography))) return false;
    if (f.chain.length && !(v.shop && f.chain.includes(v.shop.chain))) return false;
    if (f.minScore != null && (v.score == null || v.score < f.minScore)) return false;
    if (f.maxScore != null && (v.score == null || v.score > f.maxScore)) return false;
    if (text) {
      const hay = [s.name, s.description, v.shop?.name ?? '', v.shop?.geography ?? '', ...v.visits.map((x) => `${x.notes} ${x.mods}`)]
        .join(' ').toLowerCase();
      if (!hay.includes(text)) return false;
    }
    return true;
  });
}

export type GroupBy = 'none' | 'bread' | 'meat' | 'geography' | 'chain' | 'shop';

export interface Group {
  label: string;
  items: SandwichView[];
}

function groupLabel(v: SandwichView, by: GroupBy): string {
  switch (by) {
    case 'bread': return v.sandwich.bread || 'Unknown';
    case 'meat': return v.sandwich.meat || 'Unknown';
    case 'geography': return v.sandwich.homemade ? 'Homemade' : v.shop?.geography || 'Unknown';
    case 'chain': return v.sandwich.homemade ? 'Homemade' : v.shop?.chain === 'chain' ? 'Chain' : 'Local';
    case 'shop': return v.sandwich.homemade ? 'Homemade' : v.shop?.name || 'Unknown';
    default: return 'All';
  }
}

/** Groups keep the incoming item order, so sort first, then group. */
export function groupViews(views: SandwichView[], by: GroupBy): Group[] {
  const groups = new Map<string, SandwichView[]>();
  for (const v of views) {
    const label = groupLabel(v, by);
    groups.set(label, [...(groups.get(label) ?? []), v]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items })).sort((a, b) => a.label.localeCompare(b.label));
}

export type SortBy = 'score' | 'date' | 'distance' | 'name';

const toRad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function shopDistance(shop: Shop | null, from: LatLng | null): number | null {
  if (!shop || !from || shop.lat == null || shop.lng == null) return null;
  return distanceKm(from, { lat: shop.lat, lng: shop.lng });
}

/** Nulls always sort last; ties break by name. */
function nullsLast(a: number | string | null, b: number | string | null, desc: boolean): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const c = a < b ? -1 : a > b ? 1 : 0;
  return desc ? -c : c;
}

/** `rank`: his own order within a score, from dragging (defaults to the Sheet's). */
export function sortViews(views: SandwichView[], by: SortBy, from: LatLng | null = null, rank?: Map<string, number>): SandwichView[] {
  if (by === 'score') return [...views].sort(byTier(rank ?? rankMap(views, null)));
  const byName = (a: SandwichView, b: SandwichView) => a.sandwich.name.localeCompare(b.sandwich.name);
  if (by === 'distance') {
    const km = new Map<Shop | null, number | null>();
    for (const { shop } of views) if (!km.has(shop)) km.set(shop, shopDistance(shop, from));
    return [...views].sort((a, b) => nullsLast(km.get(a.shop) ?? null, km.get(b.shop) ?? null, false) || byName(a, b));
  }
  const firstOrder = (v: SandwichView) => v.visits[0]?.source_order ?? Infinity;
  return [...views].sort((a, b) => {
    let c = 0;
    if (by === 'date') c = nullsLast(a.date, b.date, true) || (a.date == null ? firstOrder(b) - firstOrder(a) : 0);
    return c || byName(a, b);
  });
}

export function bestScoreByShop(views: SandwichView[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const v of views) {
    if (!v.shop || v.score == null) continue;
    best.set(v.shop.shop_id, Math.max(best.get(v.shop.shop_id) ?? -Infinity, v.score));
  }
  return best;
}

export interface Pin {
  shop: Shop;
  lat: number;
  lng: number;
  wishlist: boolean;
  bestScore: number | null;
  count: number;
}

/** One pin per located shop that has a matching sandwich, plus wishlist shops (hollow) unless hidden. */
export function mapPins(shops: Shop[], views: SandwichView[], opts: { showWishlist?: boolean } = {}): Pin[] {
  const showWishlist = opts.showWishlist ?? true;
  const best = bestScoreByShop(views);
  const counts = new Map<string, number>();
  for (const v of views) if (v.shop) counts.set(v.shop.shop_id, (counts.get(v.shop.shop_id) ?? 0) + 1);
  const pins: Pin[] = [];
  for (const shop of shops) {
    if (shop.lat == null || shop.lng == null) continue;
    const wishlist = shop.status === 'wishlist';
    if (wishlist ? !showWishlist : !counts.has(shop.shop_id)) continue;
    pins.push({ shop, lat: shop.lat, lng: shop.lng, wishlist, bestScore: best.get(shop.shop_id) ?? null, count: counts.get(shop.shop_id) ?? 0 });
  }
  return pins;
}

export function sortWishlist(shops: Shop[], from: LatLng | null): { shop: Shop; km: number | null }[] {
  return shops
    .filter((s) => s.status === 'wishlist')
    .map((shop) => ({ shop, km: shopDistance(shop, from) }))
    .sort((a, b) => nullsLast(a.km, b.km, false) || a.shop.name.localeCompare(b.shop.name));
}

/** Default chain rule (R8): 3 or more locations is a chain. */
export function chainFromLocationCount(n: number): 'chain' | 'local' {
  return n >= 3 ? 'chain' : 'local';
}
