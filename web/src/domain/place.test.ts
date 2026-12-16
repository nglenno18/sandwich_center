import { describe, expect, it } from 'vitest';
import { formatHours, pickPlace, placeQuery, siteLabel, telHref, type OverpassPlace } from './place';

const at = { lat: 41.896, lng: -87.672 };

describe('pickPlace', () => {
  const els: OverpassPlace[] = [
    { type: 'node', id: 1, lat: 41.8961, lon: -87.6721, tags: { name: 'Corner Bar' } },
    { type: 'node', id: 2, lat: 41.8962, lon: -87.672, tags: { name: 'Red Star Deli', shop: 'deli', opening_hours: 'Mo-Fr 07:00-15:00', phone: '+1 312 555 0100', website: 'https://redstar.example', 'addr:housenumber': '1200', 'addr:street': 'W Grand Ave', 'addr:city': 'Chicago' } },
    { type: 'way', id: 3, center: { lat: 41.9, lon: -87.68 }, tags: { name: 'Red Star' } },
  ];
  it('takes the nearest place with the same name', () => {
    expect(pickPlace(els, 'Red Star', at)).toEqual({
      osm_id: 'node/2', kind: 'Deli', hours: 'Mo-Fr 07:00-15:00', phone: '+1 312 555 0100', website: 'https://redstar.example', address: '1200 W Grand Ave, Chicago',
    });
  });
  it('returns null when no name matches', () => expect(pickPlace(els, 'Bari Foods', at)).toBeNull());
  it('builds an around query', () => expect(placeQuery(at)).toContain('around:120,41.89600,-87.67200'));
});

describe('formatHours', () => {
  it('reads common OSM hours', () => {
    expect(formatHours('Mo-Fr 07:00-15:00; Sa 08:30-14:00; Su off')).toEqual(['Mon–Fri: 7 AM – 3 PM', 'Sat: 8:30 AM – 2 PM', 'Sun: Closed']);
    expect(formatHours('Tu,Th 11:00-14:00,17:00-21:00')).toEqual(['Tue, Thu: 11 AM – 2 PM, 5 PM – 9 PM']);
    expect(formatHours('24/7')).toEqual(['Open 24 hours']);
  });
  it('keeps what it cannot read', () => expect(formatHours('sunrise-sunset')).toEqual(['sunrise-sunset']));
});

it('labels links', () => {
  expect(siteLabel('https://www.redstar.com/menu')).toBe('redstar.com');
  expect(telHref('+1 (312) 555-0100')).toBe('tel:+13125550100');
});
