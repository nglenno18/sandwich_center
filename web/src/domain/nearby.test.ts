import { describe, expect, it } from 'vitest';
import type { OtherShop } from './area';
import { homeRadiusKm, newPlacesInBox, newPlacesNear, pickOne, searchArea, snapCenter, wishlistNear } from './nearby';
import type { Shop } from './types';

const me = { lat: 41.9, lng: -87.67 };
const place = (id: string, name: string, lat: number, lng: number): OtherShop => ({ id, name, lat, lng, kind: 'Deli', address: '', website: '' });
const shop = (name: string, lat: number, lng: number, status: Shop['status'] = 'visited'): Shop => ({
  shop_id: name, name, status, address: '', lat, lng, geography: '', area_type: '', chain: 'local',
  chain_override: false, location_confirmed: true, wishlist_note: '',
});

describe('newPlacesNear', () => {
  const found = [
    place('node/1', 'Far Deli', 41.95, -87.67), // ~3.5 mi north
    place('node/2', 'Bari Foods', 41.902, -87.67),
    place('node/3', 'Close Subs', 41.9005, -87.6702),
    place('node/4', 'Red Star', 41.899, -87.671), // already logged
    place('node/5', 'Wish Deli', 41.905, -87.66), // already on the want-to-try list
  ];
  const known = [shop('Red Star Bakery', 41.899, -87.671), shop('Wish Deli', 41.905, -87.66, 'wishlist')];

  it('keeps places inside the radius he has not logged or saved, nearest first', () => {
    const got = newPlacesNear(found, me, 1, known);
    expect(got.map((p) => p.name)).toEqual(['Close Subs', 'Bari Foods']);
    expect(got[0].km).toBeLessThan(got[1].km);
  });

  it('widens with the radius', () => {
    expect(newPlacesNear(found, me, 5, known).map((p) => p.name)).toContain('Far Deli');
  });
});

describe('searchArea', () => {
  it('snaps the center so nearby spots share one cached lookup', () => {
    expect(snapCenter({ lat: 41.90012, lng: -87.6710 })).toEqual(snapCenter({ lat: 41.9009, lng: -87.6705 }));
    expect(searchArea({ lat: 41.9, lng: -87.671 }, 1).geometry).toEqual(searchArea({ lat: 41.9001, lng: -87.6705 }, 1).geometry);
  });
});

describe('pickOne', () => {
  const ps = [{ id: 'a' }, { id: 'b' }];
  it('skips the last pick when there is another', () => {
    expect(pickOne(ps, 'a', () => 0)?.id).toBe('b');
  });
  it('handles one or none', () => {
    expect(pickOne([{ id: 'a' }], 'a')?.id).toBe('a');
    expect(pickOne([], null)).toBeNull();
  });
});

describe('wishlistNear', () => {
  it('keeps only want-to-try shops inside the radius', () => {
    const shops = [shop('Near Wish', 41.905, -87.67, 'wishlist'), shop('Far Wish', 41.99, -87.67, 'wishlist'), shop('Eaten', 41.9, -87.67)];
    expect(wishlistNear(shops, me, 1).map((s) => s.shop.name)).toEqual(['Near Wish']);
  });
});

describe('search this area', () => {
  const box = { south: 41.89, west: -87.67, north: 41.91, east: -87.65 };
  const found = [
    { id: 'n/1', name: 'In View Deli', lat: 41.9, lng: -87.66, kind: 'Deli', address: '', website: '' },
    { id: 'n/2', name: 'Outside Subs', lat: 41.95, lng: -87.66, kind: 'Sandwiches', address: '', website: '' },
    { id: 'n/3', name: 'Chain Sub', lat: 41.9, lng: -87.661, kind: 'Sandwiches', address: '', website: '', chain: true },
  ];
  it('keeps only local places inside the map view, nearest to him first', () => {
    const got = newPlacesInBox(found, box, { lat: 41.9, lng: -87.66 }, []);
    expect(got.map((o) => o.name)).toEqual(['In View Deli']);
    expect(got[0].km).toBeCloseTo(0, 3);
  });
  it('measures from the middle of the view when his location is off', () => {
    expect(newPlacesInBox(found, box, null, [])[0].km).toBeCloseTo(0, 3);
  });
});

describe('homeRadiusKm', () => {
  const me = { lat: 41.92, lng: -87.65 };
  const at = (km: number) => ({ lat: me.lat + km / 111.32, lng: me.lng });
  it('opens close up when enough visits are near him', () => {
    expect(homeRadiusKm(me, Array.from({ length: 12 }, (_, i) => at(0.2 * i)))).toBe(4);
  });
  it('widens when visits nearby are few', () => {
    expect(homeRadiusKm(me, [...Array.from({ length: 5 }, () => at(1)), ...Array.from({ length: 5 }, () => at(9))])).toBe(10);
  });
  it('gives up (fit everything) when they are all far away', () => {
    expect(homeRadiusKm(me, [at(300)])).toBeNull();
    expect(homeRadiusKm(me, [])).toBeNull();
  });
});
