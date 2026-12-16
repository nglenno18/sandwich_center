import { describe, expect, it } from 'vitest';
import { areaList } from './areaList';
import { fixture } from './fixtures';

describe('areaList', () => {
  it('lists each area once, A–Z', () => {
    expect(areaList(fixture.shops, 'az').map((a) => a.name)).toEqual(['Downers Grove', 'Logan Square', 'Loop', 'West Loop', 'West Town']);
  });
  it('orders north to south by where the shops are', () => {
    const ns = areaList(fixture.shops, 'ns').map((a) => a.name);
    expect(ns[0]).toBe('Logan Square');
    expect(ns.slice(-2)).toEqual(['Downers Grove', 'West Loop']); // an area with no mapped shop goes last
  });
  it('counts visited and want-to-try shops', () => {
    expect(areaList(fixture.shops, 'az').find((a) => a.name === 'Logan Square')).toMatchObject({ visited: 0, wishlist: 1 });
  });
});
