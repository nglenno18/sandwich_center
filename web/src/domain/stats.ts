import type { SandwichView } from './types';

export interface AvgRow {
  label: string;
  avg: number;
  count: number;
}

export interface Stats {
  byBread: AvgRow[];
  byMeat: AvgRow[];
  byGeography: AvgRow[];
  chainVsLocal: AvgRow[];
  topShops: AvgRow[];
  visitsPerYear: { label: string; count: number }[];
  totals: { sandwiches: number; shops: number; visits: number; avg: number | null };
}

function averages(views: SandwichView[], key: (v: SandwichView) => string): AvgRow[] {
  const acc = new Map<string, { sum: number; count: number }>();
  for (const v of views) {
    if (v.score == null) continue;
    const k = key(v);
    const a = acc.get(k) ?? { sum: 0, count: 0 };
    a.sum += v.score;
    a.count += 1;
    acc.set(k, a);
  }
  return [...acc.entries()]
    .map(([label, a]) => ({ label, avg: a.sum / a.count, count: a.count }))
    .sort((a, b) => b.avg - a.avg || b.count - a.count || a.label.localeCompare(b.label));
}

/** Scores use each sandwich's latest score; homemade sandwiches are left out of shop-based stats. */
export function computeStats(views: SandwichView[]): Stats {
  const shopViews = views.filter((v) => !v.sandwich.homemade && v.shop);
  const years = new Map<string, number>();
  for (const v of views) for (const visit of v.visits) {
    const y = visit.date ? visit.date.slice(0, 4) : 'Undated';
    years.set(y, (years.get(y) ?? 0) + 1);
  }
  const scored = shopViews.filter((v) => v.score != null);
  return {
    byBread: averages(shopViews, (v) => v.sandwich.bread || 'Unknown'),
    byMeat: averages(shopViews, (v) => v.sandwich.meat || 'Unknown'),
    byGeography: averages(shopViews, (v) => v.shop!.geography || 'Unknown'),
    chainVsLocal: averages(shopViews, (v) => (v.shop!.chain === 'chain' ? 'Chain' : 'Local')),
    topShops: averages(shopViews, (v) => v.shop!.name).slice(0, 10),
    visitsPerYear: [...years.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => (a.label === 'Undated' ? 1 : b.label === 'Undated' ? -1 : a.label.localeCompare(b.label))),
    totals: {
      sandwiches: views.length,
      shops: new Set(shopViews.map((v) => v.shop!.shop_id)).size,
      visits: views.reduce((n, v) => n + v.visits.length, 0),
      avg: scored.length ? scored.reduce((n, v) => n + v.score!, 0) / scored.length : null,
    },
  };
}
