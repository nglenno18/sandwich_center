import type { SandwichView } from './types';

/** Higher score first, no score last; ties by name. */
export function byScore(a: SandwichView, b: SandwichView): number {
  if (a.score !== b.score) {
    if (a.score == null) return 1;
    if (b.score == null) return -1;
    return b.score - a.score;
  }
  return a.sandwich.name.localeCompare(b.sandwich.name);
}

/** The rank of each sandwich he has placed by hand, from the Sheet or a local order not yet saved there. */
export function rankMap(views: SandwichView[], localOrder: string[] | null): Map<string, number> {
  if (localOrder) return new Map(localOrder.map((id, i) => [id, i + 1]));
  const m = new Map<string, number>();
  for (const v of views) if (v.sandwich.rank != null) m.set(v.sandwich.sandwich_id, v.sandwich.rank);
  return m;
}

/**
 * Score order with his own ranking on top of it: sandwiches he placed keep his order, and each one he hasn't
 * placed (new ones, say) slots in above the first placed sandwich that scored lower.
 */
export function rankedOrder(views: SandwichView[], rank: Map<string, number>): SandwichView[] {
  const placed = views.filter((v) => rank.has(v.sandwich.sandwich_id))
    .sort((a, b) => rank.get(a.sandwich.sandwich_id)! - rank.get(b.sandwich.sandwich_id)!);
  const rest = views.filter((v) => !rank.has(v.sandwich.sandwich_id)).sort(byScore);
  const out = [...placed];
  for (const v of rest) {
    const at = out.findIndex((o) => rank.has(o.sandwich.sandwich_id) && byScore(v, o) < 0 && o.score !== v.score);
    if (at < 0) out.push(v);
    else out.splice(at, 0, v);
  }
  return out;
}

/**
 * The full order after he drags `id` in the list he can see (which may be filtered): it goes just before
 * `beforeId`, or just after `afterId` when dropped at the end.
 */
export function moveTo(order: string[], id: string, target: { beforeId?: string; afterId?: string }): string[] {
  const out = order.filter((x) => x !== id);
  let at = out.length;
  if (target.beforeId && out.includes(target.beforeId)) at = out.indexOf(target.beforeId);
  else if (target.afterId && out.includes(target.afterId)) at = out.indexOf(target.afterId) + 1;
  out.splice(at, 0, id);
  return out;
}


/** Whether a place in the ranking is worth showing: the top 25, or the top 50 once there are over 100 ranked. */
export function rankWorthShowing(rank: number, total: number): boolean {
  return rank <= (total > 100 ? 50 : 25);
}
