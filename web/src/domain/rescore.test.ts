import { describe, expect, it } from 'vitest';
import { fitScores } from './rescore';

const items = (...xs: [string, number | null][]) => xs.map(([id, score]) => ({ id, score }));
const obj = (m: Map<string, number>) => Object.fromEntries(m);

describe('fitScores', () => {
  it('gives a dragged sandwich a score between its new neighbours', () => {
    // 6 dragged between 9 and 8.
    expect(obj(fitScores(items(['a', 9], ['x', 6], ['b', 8], ['c', 7]), new Set(['x'])))).toEqual({ x: 8.5 });
    // Between two 8s: one of them has to move a little.
    const m = fitScores(items(['a', 8], ['x', 5], ['b', 8]), new Set(['x']));
    expect(m.size).toBe(2);
  });

  it('uses hundredths when tenths have no room', () => {
    expect(obj(fitScores(items(['a', 8.1], ['x', 3], ['b', 8]), new Set(['x'])))).toEqual({ x: 8.05 });
  });

  it('dragged to the top goes half a point higher, capped at 10, nudging a 10 down', () => {
    expect(obj(fitScores(items(['x', 5], ['a', 9], ['b', 8]), new Set(['x'])))).toEqual({ x: 9.5 });
    expect(obj(fitScores(items(['x', 5], ['a', 9.8], ['b', 8]), new Set(['x'])))).toEqual({ x: 10 });
    expect(obj(fitScores(items(['x', 5], ['a', 10], ['b', 9]), new Set(['x'])))).toEqual({ x: 10, a: 9.5 });
  });

  it('dragged to the bottom goes half a point lower, not under 1', () => {
    expect(obj(fitScores(items(['a', 9], ['b', 8], ['x', 9.5]), new Set(['x'])))).toEqual({ x: 7.5 });
    expect(obj(fitScores(items(['a', 9], ['b', 1.2], ['x', 9.5]), new Set(['x'])))).toEqual({ x: 1 });
  });

  it('turns an old hand ranking into scores, changing as few as possible', () => {
    const m = fitScores(items(['a', 9], ['b', 6], ['c', 8], ['d', 7], ['e', 5]));
    expect(obj(m)).toEqual({ b: 8.5 });
    const order = items(['a', 9], ['b', 8.5], ['c', 8], ['d', 7], ['e', 5]);
    expect(fitScores(order).size).toBe(0);
  });

  it('breaks ties so every score is different', () => {
    const order = items(['a', 8], ['b', 8], ['c', 8]);
    const m = fitScores(order);
    const final = order.map((o) => m.get(o.id) ?? o.score!);
    expect(final[0]).toBeGreaterThan(final[1]);
    expect(final[1]).toBeGreaterThan(final[2]);
  });

  it('scores an unscored sandwich dragged into the list', () => {
    expect(obj(fitScores(items(['a', 9], ['x', null], ['b', 7]), new Set(['x'])))).toEqual({ x: 8 });
  });
});
