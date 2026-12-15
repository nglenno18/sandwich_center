import { describe, expect, it } from 'vitest';
import { drillTitle, drillViews } from './drill';
import { fixture } from './fixtures';
import { buildViews } from './logic';
import { computeStats } from './stats';

const views = buildViews(fixture);
const ids = (kind: Parameters<typeof drillViews>[1]['kind'], value = '') =>
  drillViews(views, { kind, value }).map((v) => v.sandwich.sandwich_id).sort();

describe('drillViews', () => {
  it('every Stats bar opens exactly the sandwiches it counts', () => {
    const s = computeStats(views);
    const charts = [
      ['shop', s.topShops], ['chain', s.chainVsLocal], ['bread', s.byBread], ['meat', s.byMeat], ['area', s.byGeography],
    ] as const;
    for (const [kind, rows] of charts) for (const r of rows) {
      const scored = drillViews(views, { kind, value: r.label }).filter((v) => v.score != null);
      expect(scored.length, `${kind}=${r.label}`).toBe(r.count);
    }
    for (const y of s.visitsPerYear) {
      const visits = drillViews(views, { kind: 'year', value: y.label })
        .flatMap((v) => v.visits).filter((x) => (x.date ? x.date.slice(0, 4) : 'Undated') === y.label);
      expect(visits.length, `year=${y.label}`).toBe(y.count);
    }
  });
  it('areas and chains leave out homemade; totals keep it', () => {
    expect(ids('area', 'West Town')).toEqual(['rs-italian', 'rs-turkey']);
    expect(ids('chain', 'Chain')).toEqual(['pb-wreck']);
    expect(ids('all')).toContain('home-blt');
    expect(ids('shops')).not.toContain('home-blt');
  });
  it('titles read naturally', () => {
    expect(drillTitle({ kind: 'bread', value: 'Baguette' })).toBe('On baguette');
    expect(drillTitle({ kind: 'year', value: 'Undated' })).toBe('Undated visits');
    expect(drillTitle({ kind: 'area', value: 'Logan Square' })).toBe('Logan Square');
  });
});
