import { viewsInPeriod, type Period } from './stats';
import type { SandwichView } from './types';

/** What a Stats item drills into. Labels match the ones computeStats produces. */
export type DrillKind = 'all' | 'shops' | 'visits' | 'shop' | 'chain' | 'bread' | 'meat' | 'area' | 'year' | 'month';

export const DRILL_KINDS: DrillKind[] = ['all', 'shops', 'visits', 'shop', 'chain', 'bread', 'meat', 'area', 'year', 'month'];

export interface Drill {
  kind: DrillKind;
  value: string;
  /** The Stats time period it was tapped under ('all' when left out), so the list matches the number tapped. */
  period?: Period;
}

const isShopView = (v: SandwichView) => !v.sandwich.homemade && !!v.shop;

/**
 * The sandwiches behind one Stats number or bar. Bar groups mirror computeStats:
 * shop-based ones leave out homemade sandwiches, and missing tags count as "Unknown".
 */
export function drillViews(allViews: SandwichView[], d: Drill, today = new Date()): SandwichView[] {
  const views = viewsInPeriod(allViews, d.period ?? 'all', today);
  switch (d.kind) {
    case 'all':
    case 'visits':
      return views;
    case 'shops':
      return views.filter(isShopView);
    case 'shop':
      return views.filter((v) => isShopView(v) && v.shop!.name === d.value);
    case 'chain':
      return views.filter((v) => isShopView(v) && (v.shop!.chain === 'chain' ? 'Chain' : 'Local') === d.value);
    case 'bread':
      return views.filter((v) => isShopView(v) && (v.sandwich.bread || 'Unknown') === d.value);
    case 'meat':
      return views.filter((v) => isShopView(v) && (v.sandwich.meat || 'Unknown') === d.value);
    case 'area':
      return views.filter((v) => isShopView(v) && (v.shop!.geography || 'Unknown') === d.value);
    case 'year':
      // A dated year keeps only that year's visits, so "newest first" means newest in that year.
      return d.value === 'Undated'
        ? views.filter((v) => v.visits.some((x) => !x.date))
        : viewsInPeriod(views, d.value, today);
    case 'month':
      return viewsInPeriod(views, d.value, today);
  }
}

/** How a drill list can be ordered: best score first, or most recently visited first. */
export type DrillSort = 'score' | 'date';

/** Lists made of visits open newest first; the rest open by score until he picks another order. */
export function defaultDrillSort(kind: DrillKind): DrillSort {
  return kind === 'visits' || kind === 'year' || kind === 'month' ? 'date' : 'score';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** How a Stats period reads after a title: "2026", "last 12 months", "March 2026". Empty for all time. */
export function periodLabel(period: Period | undefined): string {
  if (!period || period === 'all') return '';
  if (period === 'last12') return 'last 12 months';
  if (/^\d{4}-\d{2}$/.test(period)) return `${MONTHS[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`;
  return period;
}

export function drillTitle(d: Drill): string {
  const base = baseTitle(d);
  const p = d.kind === 'month' ? '' : periodLabel(d.period);
  return p ? `${base} · ${p}` : base;
}

function baseTitle(d: Drill): string {
  switch (d.kind) {
    case 'all': return 'All sandwiches';
    case 'shops': return 'All shops';
    case 'visits': return 'Every visit, newest first';
    case 'shop': return d.value;
    case 'chain': return d.value === 'Chain' ? 'Chain shops' : 'Local shops';
    case 'bread': return `On ${d.value === 'Unknown' ? 'unknown bread' : d.value.toLowerCase()}`;
    case 'meat': return d.value === 'Unknown' ? 'Unknown meat' : d.value;
    case 'area': return d.value;
    case 'year': return d.value === 'Undated' ? 'Undated visits' : `Visits in ${d.value}`;
    case 'month': return `Visits in ${periodLabel(d.value)}`;
  }
}
