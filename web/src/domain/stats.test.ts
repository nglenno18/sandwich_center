import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { buildViews } from './logic';
import { computeStats, datedYears, viewsInPeriod, visitsPerMonth } from './stats';

describe('computeStats (R23)', () => {
  const s = computeStats(buildViews(fixture));
  it('averages by bread (latest score per sandwich, homemade excluded)', () => {
    expect(s.byBread.find((r) => r.label === 'Baguette')).toMatchObject({ count: 1, avg: 9 });
    expect(s.byBread.find((r) => r.label === 'Sourdough')).toMatchObject({ count: 1, avg: 8 });
  });
  it('chain vs local', () => {
    expect(s.chainVsLocal.find((r) => r.label === 'Local')).toMatchObject({ count: 3, avg: 23 / 3 });
    expect(s.chainVsLocal.find((r) => r.label === 'Chain')).toMatchObject({ count: 1, avg: 5 });
  });
  it('top shops by average, best first', () => {
    expect(s.topShops[0].label).toBe("J.P. Graham's");
  });
  it('visits per year counts every visit and has an Undated bucket', () => {
    expect(s.visitsPerYear).toEqual([
      { label: '2022', count: 1 }, { label: '2023', count: 1 }, { label: '2024', count: 2 }, { label: 'Undated', count: 2 },
    ]);
  });
});

describe('time periods', () => {
  const views = buildViews(fixture);
  const today = new Date(2024, 1, 15); // Feb 2024
  it('lists years with dated visits', () => {
    expect(datedYears(views)).toEqual(['2022', '2023', '2024']);
  });
  it('keeps only visits in the period and rescoring from them', () => {
    const y2023 = viewsInPeriod(views, '2023', today);
    expect(y2023.map((v) => v.sandwich.sandwich_id)).toEqual(['jp-club']);
    expect(y2023[0]).toMatchObject({ score: 7, date: '2023-06-10' });
    expect(y2023[0].visits).toHaveLength(1);
    expect(viewsInPeriod(views, 'all', today)).toBe(views);
    expect(viewsInPeriod(views, 'last12', today).map((v) => v.sandwich.sandwich_id).sort()).toEqual(['jp-club', 'pb-wreck']);
  });
  it('counts visits per month with empty months as zero', () => {
    const all = visitsPerMonth(views, 'all', today);
    expect(all[0]).toEqual({ month: '2022-03', count: 1 });
    expect(all[all.length - 1]).toEqual({ month: '2024-02', count: 1 });
    expect(all).toHaveLength(24);
    expect(visitsPerMonth(views, 'all', new Date(2024, 5, 1)).at(-1)).toEqual({ month: '2024-06', count: 0 }); // runs to this month
    expect(all.find((m) => m.month === '2022-04')).toEqual({ month: '2022-04', count: 0 });
    const y2024 = visitsPerMonth(views, '2024', today);
    expect(y2024.map((m) => m.month)).toEqual(['2024-01', '2024-02']); // cut at this month
    expect(visitsPerMonth(views, '2023', today)).toHaveLength(12);
    expect(visitsPerMonth(views, 'last12', today)[0].month).toBe('2023-03');
  });
});
