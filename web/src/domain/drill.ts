import type { SandwichView } from './types';

/** What a Stats item drills into. Labels match the ones computeStats produces. */
export type DrillKind = 'all' | 'shops' | 'visits' | 'shop' | 'chain' | 'bread' | 'meat' | 'area' | 'year';

export const DRILL_KINDS: DrillKind[] = ['all', 'shops', 'visits', 'shop', 'chain', 'bread', 'meat', 'area', 'year'];

export interface Drill {
  kind: DrillKind;
  value: string;
}

const isShopView = (v: SandwichView) => !v.sandwich.homemade && !!v.shop;

/**
 * The sandwiches behind one Stats number or bar. Bar groups mirror computeStats:
 * shop-based ones leave out homemade sandwiches, and missing tags count as "Unknown".
 */
export function drillViews(views: SandwichView[], d: Drill): SandwichView[] {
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
      return views.filter((v) => v.visits.some((x) => (x.date ? x.date.slice(0, 4) : 'Undated') === d.value));
  }
}

export function drillTitle(d: Drill): string {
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
  }
}
