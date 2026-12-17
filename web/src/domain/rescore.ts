import type { SandwichView, Visit } from './types';

/** Scores run 1–10; we work in hundredths so the math stays exact. */
const MIN = 100;
const MAX = 1000;
/** How far above the top (or below the bottom) a sandwich lands when dragged past the end. */
const STEP = 50;

export interface ScoreItem { id: string; score: number | null }

/**
 * New scores that put `items` (top first) in strictly falling score order while changing as few as possible.
 * The longest run already in order keeps its scores; everything else, and every id in `free` (the one he just
 * dragged), gets a score between its new neighbours. Past the top it goes up to half a point higher, capped at 10;
 * if the old #1 is already 10 it is nudged down to make room. Returns only the scores that change.
 */
export function fitScores(items: ScoreItem[], free: Set<string> = new Set()): Map<string, number> {
  const h = items.map((it) => (it.score == null ? null : Math.round(it.score * 100)));
  const fixed = (i: number) => h[i] != null && !free.has(items[i].id);
  let anchors = longestFalling(h, fixed);

  let next: number[] | null = null;
  while (!next) next = place(h, anchors, (drop) => { anchors = anchors.filter((a) => a !== drop); });

  const out = new Map<string, number>();
  items.forEach((it, i) => { if (next![i] !== h[i]) out.set(it.id, next![i] / 100); });
  return out;
}

/** Indexes of the longest strictly falling run of fixed scores. */
function longestFalling(h: (number | null)[], fixed: (i: number) => boolean): number[] {
  const len: number[] = [];
  const prev: number[] = [];
  let best = -1;
  h.forEach((v, i) => {
    len[i] = 0;
    prev[i] = -1;
    if (!fixed(i)) return;
    len[i] = 1;
    for (let j = 0; j < i; j++) {
      if (len[j] && h[j]! > v! && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
    }
    if (best < 0 || len[i] > len[best]) best = i;
  });
  const run: number[] = [];
  for (let i = best; i >= 0; i = prev[i]) run.unshift(i);
  return run;
}

/** Scores for every slot given the anchors, or null after dropping an anchor that left no room. */
function place(h: (number | null)[], anchors: number[], drop: (i: number) => void): number[] | null {
  const out = h.map((v) => v ?? 0);
  const bounds = [-1, ...anchors, h.length];
  for (let g = 0; g < bounds.length - 1; g++) {
    const lo = bounds[g] + 1;
    const hi = bounds[g + 1];
    const k = hi - lo;
    if (k <= 0) continue;
    const above = bounds[g] >= 0 ? h[bounds[g]]! : null;
    const below = hi < h.length ? h[hi]! : null;
    let vals: number[] | null;
    if (above != null && below != null) {
      if (above - below - 1 < k) { drop(hi); return null; }
      vals = spread(above, below, k, false, false);
    } else if (below != null) {
      // Past the top: up to STEP per sandwich above the old top, capped at 10.
      const top = Math.min(MAX, below + STEP * k);
      if (top - below < k) { drop(hi); return null; }
      vals = spread(top, below, k, true, false);
    } else if (above != null) {
      const bottom = Math.max(MIN, above - STEP * k);
      if (above - bottom < k) { drop(bounds[g]); return null; }
      vals = spread(above, bottom, k, false, true);
    } else {
      vals = spread(MAX, MIN, k, true, true);
    }
    vals.forEach((v, j) => { out[lo + j] = v; });
  }
  return out;
}

/**
 * k falling values between `top` and `bottom` (each end included only when asked), as round as they can be:
 * whole tenths if those still fall strictly, otherwise hundredths.
 */
function spread(top: number, bottom: number, k: number, withTop: boolean, withBottom: boolean): number[] {
  const slots = k + 1 - (withTop ? 1 : 0) - (withBottom ? 1 : 0);
  const step = (top - bottom) / Math.max(slots, 1);
  const raw = Array.from({ length: k }, (_, j) => top - step * (j + (withTop ? 0 : 1)));
  const ok = (vals: number[]) => vals.every((v, j) =>
    (withTop ? v <= top : v < top) && (withBottom ? v >= bottom : v > bottom) && (j === 0 || v < vals[j - 1]));
  const tenths = raw.map((v) => Math.round(v / 10) * 10);
  return ok(tenths) ? tenths : raw.map((v) => Math.round(v));
}

/** The visit a sandwich's score comes from (see buildViews), or the latest visit if it has no score yet. */
export function scoreVisit(v: SandwichView): Visit | null {
  if (v.latest?.overall != null) return v.latest;
  return [...v.visits].reverse().find((x) => x.overall != null) ?? v.latest;
}

export const asItem = (v: SandwichView): ScoreItem => ({ id: v.sandwich.sandwich_id, score: v.score });

/** New sandwich scores (by sandwich id) as visit id → score, for the visits those scores live on. */
export function toVisitScores(order: SandwichView[], scores: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of order) {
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

