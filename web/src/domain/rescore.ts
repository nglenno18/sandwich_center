import type { SandwichView, Visit } from './types';

/**
 * Scores are half points (1, 1.5 … 10). Sandwiches with the same score keep his own order, stored as the
 * sandwich's rank (its place in the whole score list). Dragging inside a score just reorders; landing next to a
 * different score asks which score it should have.
 */

export const half = (x: number) => Math.min(10, Math.max(1, Math.round(x * 2) / 2));

/** Score high to low, then his order within a score, then name. Unscored last. */
export function byTier(rank: Map<string, number>) {
  return (a: SandwichView, b: SandwichView): number => {
    if (a.score !== b.score) {
      if (a.score == null) return 1;
      if (b.score == null) return -1;
      return b.score - a.score;
    }
    const ra = rank.get(a.sandwich.sandwich_id);
    const rb = rank.get(b.sandwich.sandwich_id);
    if (ra !== rb) {
      if (ra == null) return 1;
      if (rb == null) return -1;
      return ra - rb;
    }
    return a.sandwich.name.localeCompare(b.sandwich.name);
  };
}

export interface DropChoice {
  /** Scores it could have where it landed, high to low. */
  options: number[];
  /** Its score now (null if unscored). */
  current: number | null;
  /** The score just above and just below where it landed, if any, and which sandwiches those are. */
  above: number | null;
  below: number | null;
  aboveName?: string;
  belowName?: string;
}

const label = (v: SandwichView) => `${v.shop?.name ? `${v.shop.name} ` : ''}${v.sandwich.name}`;

/**
 * What score `id` can have at its new place in `order` (the whole list, top first, after the move). Returns null
 * when no question is needed: it landed among sandwiches of its own score.
 */
export function dropChoice(order: SandwichView[], id: string): DropChoice | null {
  const at = order.findIndex((v) => v.sandwich.sandwich_id === id);
  const current = order[at].score;
  const up = order.slice(0, at).reverse().find((v) => v.score != null);
  const down = order.slice(at + 1).find((v) => v.score != null);
  const above = up?.score ?? null;
  const below = down?.score ?? null;
  const hi = above ?? 10;
  const lo = below ?? 1;
  let options: number[] = [];
  for (let s = hi; s >= lo - 1e-9; s -= 0.5) options.push(s);
  // Past an end of the list, offer only the scores near the edge.
  if (above == null) options = options.slice(-3);
  if (below == null) options = options.slice(0, 3);
  if (options.length === 1 && options[0] === current) return null;
  return { options, current, above, below, ...(up && { aboveName: label(up) }), ...(down && { belowName: label(down) }) };
}

/**
 * The order he sees today, with scores moved to half points: each rounds to the nearest half, and if that would
 * put it above a sandwich it was below, it takes that sandwich's score instead. The order itself never changes.
 */
export function snapToHalves(order: SandwichView[]): Map<string, number> {
  const out = new Map<string, number>();
  let prev = Infinity;
  for (const v of order) {
    if (v.score == null) continue;
    const s = Math.min(half(v.score), prev);
    if (s !== v.score) out.set(v.sandwich.sandwich_id, s);
    prev = s;
  }
  return out;
}

/** The visit a sandwich's score comes from (see buildViews), or the latest visit if it has no score yet. */
export function scoreVisit(v: SandwichView): Visit | null {
  if (v.latest?.overall != null) return v.latest;
  return [...v.visits].reverse().find((x) => x.overall != null) ?? v.latest;
}

/** New sandwich scores (by sandwich id) as visit id → score, for the visits those scores live on. */
export function toVisitScores(views: SandwichView[], scores: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of views) {
    const s = scores.get(v.sandwich.sandwich_id);
    const visit = s == null ? null : scoreVisit(v);
    if (visit) out[visit.visit_id] = s!;
  }
  return out;
}

/** Views with scores not yet in the Sheet (visit id → score) laid over them. */
export function withScores(views: SandwichView[], pending: Record<string, number>): SandwichView[] {
  if (!Object.keys(pending).length) return views;
  return views.map((v) => {
    const visit = scoreVisit(v);
    const s = visit ? pending[visit.visit_id] : undefined;
    return s == null ? v : { ...v, score: s };
  });
}
