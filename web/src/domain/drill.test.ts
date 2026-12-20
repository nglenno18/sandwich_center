import { describe, expect, it } from 'vitest';
import { defaultDrillSort, drillTitle, drillViews } from './drill';
import { fixture } from './fixtures';
import { buildViews } from './logic';
import { computeStats, viewsInPeriod, visitsPerMonth } from './stats';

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
  it('a period-scoped tile or bar opens only that period\'s sandwiches', () => {
    const today = new Date(2024, 11, 1);
    const inPeriod = (kind: Parameters<typeof drillViews>[1]['kind'], value = '') =>
      drillViews(views, { kind, value, period: '2024' }, today).map((v) => v.sandwich.sandwich_id).sort();
    expect(inPeriod('all')).toEqual(['jp-club', 'pb-wreck']);
    expect(inPeriod('all')).not.toContain('rs-italian');
    const s = computeStats(viewsInPeriod(views, '2024', today));
    expect(inPeriod('all').length).toBe(s.totals.sandwiches);
    expect(drillViews(views, { kind: 'visits', value: '', period: '2024' }, today).flatMap((v) => v.visits).length).toBe(s.totals.visits);
    for (const r of s.byBread) {
      const scored = drillViews(views, { kind: 'bread', value: r.label, period: '2024' }, today).filter((v) => v.score != null);
      expect(scored.length, `bread=${r.label}`).toBe(r.count);
    }
  });
  it('a month bar opens the visits in that month', () => {
    for (const m of visitsPerMonth(views, 'all', new Date(2024, 11, 1))) {
      const got = drillViews(views, { kind: 'month', value: m.month }).flatMap((v) => v.visits);
      expect(got.length, m.month).toBe(m.count);
    }
    expect(ids('month', '2024-02')).toEqual(['pb-wreck']);
  });
  it('a year bar keeps that year\'s visits, so newest first means newest in that year', () => {
    for (const v of drillViews(views, { kind: 'year', value: '2024' })) {
      expect(v.visits.every((x) => x.date?.startsWith('2024')), v.sandwich.sandwich_id).toBe(true);
      expect(v.date?.startsWith('2024')).toBe(true);
    }
    const undated = drillViews(views, { kind: 'year', value: 'Undated' });
    expect(undated.every((v) => v.visits.some((x) => !x.date))).toBe(true);
  });
  it('visit lists open newest first, the rest by score', () => {
    expect(defaultDrillSort('year')).toBe('date');
    expect(defaultDrillSort('month')).toBe('date');
    expect(defaultDrillSort('bread')).toBe('score');
  });
  it('titles read naturally', () => {
    expect(drillTitle({ kind: 'all', value: '', period: '2026' })).toBe('All sandwiches · 2026');
    expect(drillTitle({ kind: 'month', value: '2024-03' })).toBe('Visits in March 2024');
    expect(drillTitle({ kind: 'bread', value: 'Baguette' })).toBe('On baguette');
    expect(drillTitle({ kind: 'year', value: 'Undated' })).toBe('Undated visits');
    expect(drillTitle({ kind: 'area', value: 'Logan Square' })).toBe('Logan Square');
  });
});
