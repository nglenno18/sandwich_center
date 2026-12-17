import { describe, expect, it } from 'vitest';
import { sandwich, visit } from './fixtures';
import { PHOTO_REPAIRS, planPhotoFix } from './photoFix';
import type { Dataset } from './types';

/** The data as the first fix left it: every repair's visit still has its `was` photo. */
function asLeft(): Dataset {
  return {
    shops: [],
    sandwiches: PHOTO_REPAIRS.map((r) => sandwich({ sandwich_id: r.visit.replace(/-1$/, '') })),
    visits: PHOTO_REPAIRS.map((r) => visit({ visit_id: r.visit, sandwich_id: r.visit.replace(/-1$/, ''), photo_id: r.was })),
    lists: { bread: [], meat: [] },
  };
}

describe('planPhotoFix', () => {
  it('lists every visit still to fix, with the photo it should end up with', () => {
    const rows = planPhotoFix(asLeft());
    expect(rows).toHaveLength(19);
    const doms = rows.find((r) => r.visit.visit_id === 'doms-fresh-market-primos-turkey-1')!;
    // Dom's gets the photo that's on Milk & Honey now (the Primos Turkey with Mama Lil's peppers).
    expect(doms.next).toBe('1XY4zPAeanLCgT70KNKXQPmz1WkdXStzW');
    expect(rows.filter((r) => r.asset).map((r) => r.visit.visit_id)).toEqual([
      'nonnas-sandwich-and-sundries-cold-cut-1', 'red-star-deli-1', 'bodega-bay-turkey-panini-1', 'sopraffina-4-cortina-1']);
  });

  it('never gives two visits the same photo', () => {
    const wants = PHOTO_REPAIRS.flatMap((r) => (r.want ? [r.want] : []));
    expect(new Set(wants).size).toBe(wants.length);
  });

  it('drops visits as they are fixed, in any order, and is gone when all are done', () => {
    const d = asLeft();
    const rows = planPhotoFix(d);
    for (const r of [...rows].reverse().slice(0, 5)) d.visits.find((v) => v.visit_id === r.visit.visit_id)!.photo_id = r.next || 'uploaded';
    expect(planPhotoFix(d)).toHaveLength(14);
    for (const r of rows) d.visits.find((v) => v.visit_id === r.visit.visit_id)!.photo_id = r.next || 'uploaded';
    expect(planPhotoFix(d)).toHaveLength(0);
  });

  it('leaves alone a visit whose photo was changed by hand, or that is gone', () => {
    const d = asLeft();
    d.visits.find((v) => v.visit_id === 'doms-fresh-market-primos-turkey-1')!.photo_id = 'my-own-photo';
    d.visits = d.visits.filter((v) => v.visit_id !== 'red-star-deli-1');
    const ids = planPhotoFix(d).map((r) => r.visit.visit_id);
    expect(ids).not.toContain('doms-fresh-market-primos-turkey-1');
    expect(ids).not.toContain('red-star-deli-1');
    expect(ids).toHaveLength(17);
  });
});
