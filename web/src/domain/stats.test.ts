import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { buildViews } from './logic';
import { computeStats } from './stats';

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
