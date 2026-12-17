import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { buildViews } from './logic';
import { byTier, dropChoice, half, snapToHalves } from './rescore';
import type { SandwichView } from './types';

const view = (id: string, score: number | null) => ({ sandwich: { sandwich_id: id, name: id }, score } as unknown as SandwichView);
const list = (...xs: [string, number | null][]) => xs.map(([id, s]) => view(id, s));

describe('half', () => {
  it('rounds to the nearest half point, 1–10', () => {
    expect([8.4, 8.2, 8.75, 9.9, 0.4].map(half)).toEqual([8.5, 8, 9, 10, 1]);
  });
});

describe('byTier', () => {
  it('sorts by score, then his order within a score', () => {
    const order = list(['a', 8.5], ['b', 9], ['c', 8.5], ['d', null]).sort(byTier(new Map([['c', 1], ['a', 2]])));
    expect(order.map((v) => v.sandwich.sandwich_id)).toEqual(['b', 'c', 'a', 'd']);
  });
});

describe('dropChoice', () => {
  it('asks nothing inside its own score', () => {
    expect(dropChoice(list(['a', 8.5], ['x', 8.5], ['b', 8.5]), 'x')).toBeNull();
  });
  it('offers keep or bump at the top of its score', () => {
    expect(dropChoice(list(['a', 9], ['x', 8.5], ['b', 8.5]), 'x')).toEqual({ options: [9, 8.5], current: 8.5, above: 9, below: 8.5, aboveName: 'a', belowName: 'b' });
  });
  it('offers every half point between two scores further apart', () => {
    expect(dropChoice(list(['a', 9], ['x', 6], ['b', 8]), 'x')?.options).toEqual([9, 8.5, 8]);
  });
  it('dropped inside another score, that is the only option', () => {
    expect(dropChoice(list(['a', 8], ['x', 6], ['b', 8]), 'x')?.options).toEqual([8]);
  });
  it('past the top or bottom offers the scores near the edge', () => {
    expect(dropChoice(list(['x', 6], ['a', 9]), 'x')?.options).toEqual([10, 9.5, 9]);
    expect(dropChoice(list(['a', 3], ['x', 6]), 'x')?.options).toEqual([3, 2.5, 2]);
  });
});

describe('snapToHalves', () => {
  it('moves in-between scores to half points without changing the order', () => {
    // 8.75 → 9 would jump above the 8.8 above it (also 9), so ties are fine; 8.4 → 8.5.
    const order = list(['a', 9], ['b', 8.75], ['c', 8.5], ['d', 8.4], ['e', 7]);
    expect(Object.fromEntries(snapToHalves(order))).toEqual({ b: 9, d: 8.5 });
  });
  it('an old hand ranking above a higher score takes the score above it', () => {
    expect(Object.fromEntries(snapToHalves(list(['a', 9], ['b', 6], ['c', 8])))).toEqual({ c: 6 });
  });
  it('leaves half-point scores in order alone', () => {
    expect(snapToHalves(buildViews(fixture).sort(byTier(new Map()))).size).toBe(0);
  });
});
