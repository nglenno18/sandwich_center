import { describe, expect, it } from 'vitest';
import { sandwich, visit } from './fixtures';
import { PHOTO_MOVES, planPhotoFix } from './photoFix';
import type { Dataset } from './types';

/** The data as the original import left it: each "from" visit holds the photo of the visit after it. */
function imported(): Dataset {
  const ids = [...new Set(PHOTO_MOVES.flat())];
  const photoOf = new Map(PHOTO_MOVES.map(([f, t]) => [f, `photo-of-${t}`]));
  return {
    shops: [],
    sandwiches: ids.map((id) => sandwich({ sandwich_id: id.replace(/-1$/, '') })),
    visits: ids.map((id) => visit({ visit_id: id, sandwich_id: id.replace(/-1$/, ''), photo_id: photoOf.get(id) ?? '' })),
    lists: { bread: [], meat: [] },
  };
}

describe('planPhotoFix', () => {
  it('gives every photo to the entry under it and clears the ones that had none', () => {
    const { rows, blocked } = planPhotoFix(imported());
    expect(blocked).toBe('');
    const next = new Map(rows.map((r) => [r.visit.visit_id, r.next]));
    expect(next.get('cheba-hut-the-kind-1')).toBe('photo-of-cheba-hut-the-kind-1');
    expect(next.get('falcons-turkey-on-sour-panini-1')).toBe('photo-of-falcons-turkey-on-sour-panini-1');
    expect(next.get('red-star-deli-1')).toBe('photo-of-red-star-deli-1');
    expect(next.get('nonnas-sandwich-and-sundries-roasted-turkey-sandwich-1')).toBe('');
    // Every visit ends up with its own photo or none.
    for (const r of rows) expect(r.next === '' || r.next === `photo-of-${r.visit.visit_id}`).toBe(true);
    expect(rows).toHaveLength(38);
  });

  it('is not offered again once applied', () => {
    const d = imported();
    const { rows } = planPhotoFix(d);
    for (const r of rows) d.visits.find((v) => v.visit_id === r.visit.visit_id)!.photo_id = r.next;
    expect(planPhotoFix(d).blocked).toMatch(/Already fixed/);
  });

  it('is not offered when the data is not from that import', () => {
    expect(planPhotoFix({ shops: [], sandwiches: [], visits: [], lists: { bread: [], meat: [] } }).blocked).toMatch(/gone/);
  });
});
