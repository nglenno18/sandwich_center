import type { Shop } from './types';

export type AreaSort = 'az' | 'ns';

export interface AreaItem {
  name: string;
  /** Average latitude of its mapped shops, for the north-to-south order. */
  lat: number | null;
  visited: number;
  wishlist: number;
}

/** Every area his shops (eaten at or want to try) are in, A–Z or north to south. */
export function areaList(shops: Shop[], sort: AreaSort): AreaItem[] {
  const by = new Map<string, { lats: number[]; visited: number; wishlist: number }>();
  for (const s of shops) {
    if (!s.geography) continue;
    const a = by.get(s.geography) ?? { lats: [], visited: 0, wishlist: 0 };
    if (s.lat != null) a.lats.push(s.lat);
    if (s.status === 'wishlist') a.wishlist++; else a.visited++;
    by.set(s.geography, a);
  }
  const items = [...by].map(([name, a]) => ({
    name, visited: a.visited, wishlist: a.wishlist,
    lat: a.lats.length ? a.lats.reduce((n, x) => n + x, 0) / a.lats.length : null,
  }));
  return items.sort(sort === 'ns'
    ? (a, b) => (b.lat ?? -Infinity) - (a.lat ?? -Infinity) || a.name.localeCompare(b.name)
    : (a, b) => a.name.localeCompare(b.name));
}
