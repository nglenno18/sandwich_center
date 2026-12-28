import { describe, expect, it } from 'vitest';
import { fixture, visit } from './fixtures';
import {
  applyFilters, bestScoreByShop, buildViews, chainFromLocationCount, compareDates, distanceKm, emptyFilters,
  groupViews, mapPins, sortViews, sortWishlist, averageScore, rankingVisit,
} from './logic';

const views = buildViews(fixture);
const ids = (vs: { sandwich: { sandwich_id: string } }[]) => vs.map((v) => v.sandwich.sandwich_id);

describe('buildViews', () => {
  it('joins shop and orders visits, latest score wins', () => {
    const club = views.find((v) => v.sandwich.sandwich_id === 'jp-club')!;
    expect(club.shop?.name).toBe("J.P. Graham's");
    expect(club.visits.map((v) => v.visit_id)).toEqual(['jp-club-1', 'jp-club-2']);
    expect(club.score).toBe(8);
    expect(club.date).toBe('2024-01-05');
  });
  it('homemade has no shop', () => {
    expect(views.find((v) => v.sandwich.homemade)!.shop).toBeNull();
  });
  it('undated visits sort after dated ones, in doc order', () => {
    const vs = [
      visit({ visit_id: 'a', sandwich_id: 's', source_order: 2 }),
      visit({ visit_id: 'b', sandwich_id: 's', date: '2020-01-01', source_order: 9 }),
      visit({ visit_id: 'c', sandwich_id: 's', source_order: 1 }),
    ];
    expect([...vs].sort(compareDates).map((v) => v.visit_id)).toEqual(['b', 'c', 'a']);
  });
});

describe('applyFilters (R13, R15)', () => {
  it('hides homemade by default and shows it when asked', () => {
    expect(ids(applyFilters(views, emptyFilters()))).not.toContain('home-blt');
    expect(ids(applyFilters(views, { ...emptyFilters(), homemade: 'only' }))).toEqual(['home-blt']);
    expect(ids(applyFilters(views, { ...emptyFilters(), homemade: 'include' }))).toContain('home-blt');
  });
  it('combines bread, prep and chain (AND across, OR within)', () => {
    const f = { ...emptyFilters(), bread: ['Baguette', 'Sourdough'], prep: ['Toasted'], chain: ['local' as const] };
    expect(ids(applyFilters(views, f)).sort()).toEqual(['jp-club', 'rs-italian']);
  });
  it('filters by meat, shape, geography', () => {
    expect(ids(applyFilters(views, { ...emptyFilters(), meat: ['Ham'] }))).toEqual(['pb-wreck']);
    expect(ids(applyFilters(views, { ...emptyFilters(), shape: ['Sliced bread'] }))).toEqual(['jp-club']);
    expect(ids(applyFilters(views, { ...emptyFilters(), geography: ['West Town'] })).sort()).toEqual(['rs-italian', 'rs-turkey']);
  });
  it('filters by score range, excluding unscored', () => {
    expect(ids(applyFilters(views, { ...emptyFilters(), minScore: 8 })).sort()).toEqual(['jp-club', 'rs-italian']);
    expect(ids(applyFilters(views, { ...emptyFilters(), maxScore: 5 }))).toEqual(['pb-wreck']);
  });
  it('text search matches name, shop and notes', () => {
    expect(ids(applyFilters(views, { ...emptyFilters(), text: 'graham' }))).toEqual(['jp-club']);
  });
});

describe('groupViews (R16)', () => {
  it('groups by bread, sorted by label', () => {
    const g = groupViews(views, 'bread');
    expect(g.map((x) => x.label)).toEqual(['Baguette', 'Ciabatta', 'Hoagie', 'Sourdough']);
    expect(ids(g[3].items).sort()).toEqual(['home-blt', 'jp-club']);
  });
  it('groups by chain and by shop, homemade under its own label', () => {
    expect(groupViews(views, 'chain').map((x) => x.label)).toEqual(['Chain', 'Homemade', 'Local']);
    expect(groupViews(views, 'shop').map((x) => x.label)).toContain('Homemade');
  });
  it('none gives a single group', () => {
    expect(groupViews(views, 'none')).toHaveLength(1);
  });
});

describe('sortViews (R17)', () => {
  it('by score descending, unscored last', () => {
    expect(ids(sortViews(views, 'score'))[0]).toBe('rs-italian');
  });
  it('by date newest first, undated last', () => {
    const s = ids(sortViews(views, 'date'));
    expect(s.slice(0, 3)).toEqual(['pb-wreck', 'jp-club', 'rs-italian']);
  });
  it('by distance from a point, no-location last', () => {
    const s = ids(sortViews(views, 'distance', { lat: 41.79, lng: -88.0 }));
    expect(s[0]).toBe('jp-club');
    expect(s[s.length - 1]).toBe('home-blt');
  });
});

describe('distance and pins (R14, R24, R25)', () => {
  it('distanceKm is about right for Loop to Downers Grove', () => {
    const d = distanceKm({ lat: 41.881, lng: -87.628 }, { lat: 41.79, lng: -88.01 });
    expect(d).toBeGreaterThan(30);
    expect(d).toBeLessThan(35);
  });
  it('best score per shop uses each sandwich latest score', () => {
    const best = bestScoreByShop(views);
    expect(best.get('red-star')).toBe(9);
    expect(best.get('jp')).toBe(8);
  });
  it('pins: one per located shop, wishlist hollow, homemade none', () => {
    const pins = mapPins(fixture.shops, views);
    expect(pins.map((p) => p.shop.shop_id).sort()).toEqual(['jp', 'potbelly', 'red-star', 'wish']);
    expect(pins.find((p) => p.shop.shop_id === 'wish')!.wishlist).toBe(true);
  });
  it('pins follow filtered views but keep wishlist unless filtered out', () => {
    const filtered = applyFilters(views, { ...emptyFilters(), meat: ['Ham'] });
    expect(mapPins(fixture.shops, filtered).map((p) => p.shop.shop_id).sort()).toEqual(['potbelly', 'wish']);
    expect(mapPins(fixture.shops, filtered, { showWishlist: false }).map((p) => p.shop.shop_id)).toEqual(['potbelly']);
  });
  it('wishlist sorted by distance', () => {
    const shops = [...fixture.shops, { ...fixture.shops[3], shop_id: 'wish2', lat: 41.8, lng: -88.0 }];
    expect(sortWishlist(shops, { lat: 41.79, lng: -88.01 }).map((x) => x.shop.shop_id)).toEqual(['wish2', 'wish']);
  });
});

describe('chain rule (R8)', () => {
  it('3+ locations is a chain', () => {
    expect(chainFromLocationCount(1)).toBe('local');
    expect(chainFromLocationCount(2)).toBe('local');
    expect(chainFromLocationCount(3)).toBe('chain');
  });
});

describe('repeat visits', () => {
  it('averages every scored visit, only once there are two', () => {
    const club = fixture.visits.filter((v) => v.sandwich_id === 'jp-club');
    expect(averageScore(club)).toEqual({ avg: 7.5, n: 2 });
    expect(averageScore(club.slice(0, 1))).toBeNull();
    expect(averageScore([...club, visit({ visit_id: 'x', sandwich_id: 'jp-club', overall: null })])).toEqual({ avg: 7.5, n: 2 });
  });
  it('the latest scored visit ranks the sandwich', () => {
    const club = fixture.visits.filter((v) => v.sandwich_id === 'jp-club');
    expect(rankingVisit([...club].reverse())?.visit_id).toBe('jp-club-2');
    expect(rankingVisit([])).toBeNull();
  });
});

it('sorts Near me with one distance calculation per shop even with multiple sandwiches', () => {
  // Each calculation needs the origin. Keep the work proportional to shops, not comparator calls.
  let calculations = 0;
  const origin = { lat: 41.79, get lng() { calculations++; return -88; } };
  const ordered = sortViews(views, 'distance', origin);
  expect(ids(ordered)).toEqual(['jp-club', 'rs-italian', 'rs-turkey', 'pb-wreck', 'home-blt']);
  expect(calculations).toBe(3);
});
