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

/**
 * 'all', 'last12' (the 12 months up to this one), a year like '2024' or a month like '2024-03'.
 * Undated visits only count under 'all'.
 */
export type Period = string;

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}

function periodRange(period: Period, today: Date): [string, string] | null {
  if (period === 'all') return null;
  const now = monthKey(today);
  if (period === 'last12') return [addMonths(now, -11), now];
  if (/^\d{4}-\d{2}$/.test(period)) return [period, period];
  return [`${period}-01`, `${period}-12`];
}

/** Years that have at least one dated visit, oldest first. */
export function datedYears(views: SandwichView[]): string[] {
  const ys = new Set<string>();
  for (const v of views) for (const visit of v.visits) if (visit.date) ys.add(visit.date.slice(0, 4));
  return [...ys].sort();
}

/**
 * Keep only visits inside the period, and only sandwiches that have one. A sandwich's score and date
 * become those of its latest visit in the period, so "2024" shows how sandwiches rated in 2024.
 */
export function viewsInPeriod(views: SandwichView[], period: Period, today = new Date()): SandwichView[] {
  const range = periodRange(period, today);
  if (!range) return views;
  const [from, to] = range;
  const out: SandwichView[] = [];
  for (const v of views) {
    const visits = v.visits.filter((x) => x.date && x.date.slice(0, 7) >= from && x.date.slice(0, 7) <= to);
    if (!visits.length) continue;
    const latest = visits[visits.length - 1];
    const scored = [...visits].reverse().find((x) => x.overall != null) ?? null;
    out.push({ ...v, visits, latest, score: latest.overall ?? scored?.overall ?? null, date: latest.date });
  }
  return out;
}

/**
 * Visits per month, every month in the span (empty months count as 0, so dips show). 'all' spans the
 * first dated month to this month; a year spans January to December, cut at this month for the current year.
 */
export function visitsPerMonth(views: SandwichView[], period: Period, today = new Date()): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const v of views) for (const visit of v.visits) {
    if (!visit.date) continue;
    const m = visit.date.slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  let range = periodRange(period, today);
  if (!range) {
    const months = [...counts.keys()].sort();
    if (!months.length) return [];
    const now = monthKey(today);
    const lastMonth = months[months.length - 1];
    range = [months[0], lastMonth > now ? lastMonth : now]; // run up to this month, so a quiet spell shows
  }
  const now = monthKey(today);
  const end = range[1] > now && range[0] <= now ? now : range[1];
  const out = [];
  for (let m = range[0]; m <= end; m = addMonths(m, 1)) out.push({ month: m, count: counts.get(m) ?? 0 });
  return out;
}
