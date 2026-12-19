import type { SaveVisitInput } from './api-types';
import type { Visit } from './types';

const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

/** Two visits were the same experience: same scores, price, changes and notes. Date and photo don't count. */
export function sameExperience(a: Visit, b: Visit): boolean {
  return a.overall === b.overall && a.bread_score === b.bread_score && a.fillings_score === b.fillings_score
    && a.value_score === b.value_score && a.price === b.price && a.score_status === b.score_status
    && lines(a.mods) === lines(b.mods) && lines(a.notes) === lines(b.notes);
}

/**
 * Runs of back-to-back visits that were the same experience, kept in the order given.
 * Each repeat stays its own dated visit (for stats and timelines); this is only for showing them as one card.
 */
export function groupRepeats(visits: Visit[]): Visit[][] {
  const groups: Visit[][] = [];
  for (const v of visits) {
    const last = groups[groups.length - 1];
    if (last && sameExperience(last[0], v)) last.push(v);
    else groups.push([v]);
  }
  return groups;
}

/** A new visit, dated `date`, repeating `v` exactly: same scores, price, changes and notes, no photo. */
export function repeatPayload(v: Visit, date: string): SaveVisitInput {
  return {
    sandwich: { sandwich_id: v.sandwich_id },
    visit: {
      date, overall: v.overall, bread_score: v.bread_score, fillings_score: v.fillings_score, value_score: v.value_score,
      price: v.price, mods: v.mods, notes: v.notes, score_status: 'confirmed',
    },
  };
}
