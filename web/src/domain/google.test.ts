import { describe, expect, it } from 'vitest';
import { fromGoogle, mergeFound, splitAddress, type OtherShop } from './area';
import type { GooglePlace } from './api-types';
import { googleMapsUrl, googleSearchUrl } from '../ui/format';

const g = (name: string, type: string, types: string[] = [type], extra: Partial<GooglePlace> = {}): GooglePlace => ({
  id: name.replace(/\W/g, ''), name, lat: 41.79, lng: -88.01, address: '5100 Main St, Downers Grove, IL 60515, USA', type, label: 'Sandwich shop', types, ...extra,
});

describe('fromGoogle', () => {
  it('keeps sandwich shops and delis, with street and town split out', () => {
    const [shop] = fromGoogle([g('Rye Deli', 'deli')]);
    expect(shop).toMatchObject({ id: 'google/RyeDeli', name: 'Rye Deli', address: '5100 Main St', city: 'Downers Grove', source: 'google', kind: 'Sandwich shop' });
    expect(fromGoogle([g('Tony Sandwiches', 'sandwich_shop'), g("Gino's", 'restaurant', ['restaurant', 'sandwich_shop'])])).toHaveLength(2);
  });

  it('drops burger, pizza and beef places, plain restaurants, and grocery stores without a sandwich name', () => {
    expect(fromGoogle([
      g('Burger Barn', 'hamburger_restaurant', ['hamburger_restaurant', 'sandwich_shop']),
      g('Pizza Pal', 'pizza_restaurant'),
      g("Al's Beef", 'sandwich_shop'),
      g('Some Bistro', 'restaurant'),
      g('Fresh Farms', 'grocery_store', ['grocery_store', 'deli']),
    ])).toEqual([]);
    expect(fromGoogle([g('Caputo Italian Market', 'grocery_store')])).toHaveLength(1);
  });

  it('marks chains, and keeps everything for a search by name', () => {
    expect(fromGoogle([g("Jimmy John's", 'sandwich_shop')])[0].chain).toBe(true);
    expect(fromGoogle([g('Some Bistro', 'restaurant')], { anyFood: true })).toHaveLength(1);
  });

  it('splits short addresses sensibly', () => {
    expect(splitAddress('Downers Grove, IL')).toEqual({ address: '', city: 'Downers Grove' });
    expect(splitAddress('')).toEqual({ address: '', city: '' });
  });
});

describe('mergeFound', () => {
  const osm: OtherShop = { id: 'node/1', name: 'Rye Deli & Drink', lat: 41.7901, lng: -88.0101, kind: 'Deli', address: '5100 Main St', website: 'https://rye.example' };
  it('drops a Google twin of an OpenStreetMap place but takes its town', () => {
    const out = mergeFound([osm], fromGoogle([g('Rye Deli & Drink', 'deli'), g('New Sub Co', 'sandwich_shop', ['sandwich_shop'], { lat: 41.8 })]));
    expect(out.map((o) => o.id)).toEqual(['node/1', 'google/NewSubCo']);
    expect(out[0].city).toBe('Downers Grove');
    expect(osm.city).toBeUndefined();
  });
});

describe('Google links', () => {
  it('searches Google for the name with its street and town', () => {
    expect(googleSearchUrl({ name: 'Rye Deli', address: '5100 Main St', city: 'Downers Grove' })).toBe('https://www.google.com/search?q=Rye%20Deli%205100%20Main%20St%20Downers%20Grove');
    expect(googleSearchUrl({ name: 'Bari', address: '' })).toBe('https://www.google.com/search?q=Bari%20Chicago%20area');
  });
  it('opens Google Maps by place ID for Google places', () => {
    const [p] = fromGoogle([g('Rye Deli', 'deli')]);
    expect(googleMapsUrl(p)).toContain('query_place_id=RyeDeli');
  });
});

describe('chains he flagged', () => {
  it('leaves out Honey Baked Ham, Mr. Submarine and grocery-store delis', () => {
    const found = fromGoogle([
      g('HoneyBaked Ham Company', 'sandwich_shop'), g('Honey Baked Ham', 'deli'), g('Mr. Submarine', 'sandwich_shop'),
      g('Mr Submarine', 'sandwich_shop'), g('Jewel-Osco Deli', 'deli'), g("Mariano's Deli", 'deli'),
    ]);
    expect(found.every((o) => o.chain)).toBe(true);
    expect(fromGoogle([g('Jewell Street Deli', 'deli'), g('Targeted Subs', 'sandwich_shop')]).some((o) => o.chain)).toBe(false);
  });
});
