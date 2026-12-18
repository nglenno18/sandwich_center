import { describe, expect, it } from 'vitest';
import { fixture } from './fixtures';
import { buildViews, sortViews } from './logic';
import { moveTo, rankMap, rankWindow, rankedOrder } from './rank';

const views = buildViews(fixture);
const ids = (vs: { sandwich: { sandwich_id: string } }[]) => vs.map((v) => v.sandwich.sandwich_id);

describe('ranking the score list', () => {
  it('is plain score order until he ranks anything', () => {
    expect(ids(sortViews(views, 'score', null, new Map()))).toEqual(ids(sortViews(views, 'score')));
  });

  it('keeps his order, and slots sandwiches he has not placed in by score', () => {
    // Scores: rs-italian 9, jp-club 8, home-blt 7, rs-turkey 6, pb-wreck 5. He put the Wreck on top of the turkey.
    const rank = rankMap(views, ['rs-italian', 'pb-wreck', 'rs-turkey']);
    expect(ids(rankedOrder(views, rank))).toEqual(['rs-italian', 'jp-club', 'home-blt', 'pb-wreck', 'rs-turkey']);
  });

  it('reads ranks from the Sheet when nothing is waiting on this device', () => {
    const withRanks = views.map((v) => ({ ...v, sandwich: { ...v.sandwich, rank: v.sandwich.sandwich_id === 'rs-turkey' ? 1 : null } }));
    expect(ids(sortViews(withRanks, 'score', null, rankMap(withRanks, null)))[0]).toBe('rs-italian');
    expect([...rankMap(withRanks, null).entries()]).toEqual([['rs-turkey', 1]]);
    expect(rankMap(withRanks, []).size).toBe(0);
  });

  it('moves a sandwich before or after another', () => {
    const order = ['a', 'b', 'c', 'd'];
    expect(moveTo(order, 'd', { beforeId: 'b' })).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTo(order, 'a', { afterId: 'c' })).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(order, 'b', {})).toEqual(['a', 'c', 'd', 'b']);
  });
});

describe('the ranking around one sandwich', () => {
  const ranks = new Map(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => [id, i + 1]));
  it('centres the sandwich with two above and two below', () => {
    expect(rankWindow(ranks, 'd')).toEqual(['b', 'c', 'd', 'e', 'f']);
  });
  it('keeps five rows at the top and bottom of the list', () => {
    expect(rankWindow(ranks, 'a')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(rankWindow(ranks, 'g')).toEqual(['c', 'd', 'e', 'f', 'g']);
  });
  it('shows the whole list when it is short, and nothing for an unranked sandwich', () => {
    expect(rankWindow(new Map([['x', 1], ['y', 2]]), 'y')).toEqual(['x', 'y']);
    expect(rankWindow(ranks, 'zzz')).toEqual([]);
  });
});
