import { describe, expect, it } from 'vitest';
import { href, parseHash } from './route';

describe('routes', () => {
  it('round-trips', () => {
    for (const r of [
      { name: 'home' }, { name: 'sandwich', id: 'a b' }, { name: 'sandwich', id: 'a', visit: 'a-2' }, { name: 'shop', id: 'red star' }, { name: 'editSandwich', id: 'rs/1' }, { name: 'wishlist' }, { name: 'stats' },
      { name: 'add', shopId: 'rs' }, { name: 'edit', visitId: 'v-1' }, { name: 'review' },
      { name: 'areas' }, { name: 'areas', area: 'Logan Square' },
    ] as const) {
      expect(parseHash(href(r))).toEqual(r.name === 'add' ? { name: 'add', shopId: 'rs', sandwichId: undefined } : r);
    }
  });
  it('unknown paths go home', () => expect(parseHash('#/nope')).toEqual({ name: 'home' }));
});

describe('stats drill-down routes', () => {
  it('round-trips area and year drills, including spaces', () => {
    const r = { name: 'drill', kind: 'area', value: 'Logan Square' } as const;
    expect(href(r)).toBe('#/stats/area/Logan%20Square');
    expect(parseHash(href(r))).toEqual(r);
    expect(parseHash('#/stats/all')).toEqual({ name: 'drill', kind: 'all', value: '' });
    expect(parseHash('#/stats/all?p=2026')).toEqual({ name: 'drill', kind: 'all', value: '', period: '2026' });
    expect(href({ name: 'drill', kind: 'bread', value: 'Sub roll', period: 'last12' })).toBe('#/stats/bread/Sub%20roll?p=last12');
    expect(href({ name: 'drill', kind: 'all', value: '', period: 'all' })).toBe('#/stats/all');
    expect(parseHash('#/stats/bogus/x')).toEqual({ name: 'stats' });
  });
});

it('a copy-visit link round-trips', () => {
  expect(href({ name: 'add', copyFrom: 'jp-club-2' })).toBe('#/add?copy=jp-club-2');
  expect(parseHash('#/add?copy=jp-club-2')).toMatchObject({ name: 'add', copyFrom: 'jp-club-2' });
});
