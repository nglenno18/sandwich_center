import { describe, expect, it } from 'vitest';
import {
  areaQuery, circleAround, geometryBbox, normalizeName, otherShopsInArea, overpassQuery, parseOverpass, pickBoundary, pointInArea,
  type AreaGeometry, type OtherShop,
} from './area';
import { fixture } from './fixtures';
import { distanceKm } from './logic';

// A box around West Town with a hole in one corner.
const square: AreaGeometry = {
  type: 'Polygon',
  coordinates: [
    [[-87.69, 41.88], [-87.65, 41.88], [-87.65, 41.91], [-87.69, 41.91], [-87.69, 41.88]],
    [[-87.69, 41.88], [-87.68, 41.88], [-87.68, 41.885], [-87.69, 41.885], [-87.69, 41.88]],
  ],
};
const other = (o: Partial<OtherShop>): OtherShop => ({ id: 'node/1', name: 'X', lat: 41.9, lng: -87.66, kind: 'Deli', address: '', website: '', ...o });

describe('area geometry', () => {
  it('point in polygon respects holes and multipolygons', () => {
    expect(pointInArea({ lat: 41.9, lng: -87.66 }, square)).toBe(true);
    expect(pointInArea({ lat: 41.882, lng: -87.685 }, square)).toBe(false); // in the hole
    expect(pointInArea({ lat: 41.95, lng: -87.66 }, square)).toBe(false);
    const multi: AreaGeometry = { type: 'MultiPolygon', coordinates: [square.coordinates, [[[-88, 41], [-87.9, 41], [-87.9, 41.1], [-88, 41]]]] };
    expect(pointInArea({ lat: 41.02, lng: -87.92 }, multi)).toBe(true);
  });
  it('bbox', () => {
    expect(geometryBbox(square)).toEqual({ south: 41.88, west: -87.69, north: 41.91, east: -87.65 });
  });
  it('fallback circle covers every shop with room to spare', () => {
    const pts = [{ lat: 41.9, lng: -87.67 }, { lat: 41.91, lng: -87.68 }];
    const c = circleAround(pts);
    for (const p of pts) expect(pointInArea(p, c)).toBe(true);
    const one = circleAround([{ lat: 41.9, lng: -87.67 }]);
    const [lng, lat] = (one as { coordinates: [number, number][][] }).coordinates[0][0];
    expect(distanceKm({ lat, lng }, { lat: 41.9, lng: -87.67 })).toBeCloseTo(1, 1);
  });
});

describe('boundary search', () => {
  it('scopes city neighborhoods to Chicago', () => {
    expect(areaQuery('Wicker Park', 'chicago')).toBe('Wicker Park, Chicago, Illinois');
    expect(areaQuery('Hinsdale', 'suburb')).toBe('Hinsdale, Illinois');
  });
  it('skips points and outlines far from his shops', () => {
    const far = { type: 'Polygon', coordinates: [[[-90, 40], [-89.9, 40], [-89.9, 40.1], [-90, 40]]] };
    const results = [{ geojson: { type: 'Point', coordinates: [-87.67, 41.9] } }, { geojson: far }, { geojson: square, display_name: 'West Town' }];
    expect(pickBoundary(results, [{ lat: 41.9, lng: -87.67 }])).toMatchObject({ approximate: false, source: 'West Town' });
    expect(pickBoundary(results.slice(0, 2), [{ lat: 41.9, lng: -87.67 }])).toBeNull();
  });
});

describe('other sandwich shops', () => {
  it('builds a bounded Overpass query', () => {
    const q = overpassQuery(geometryBbox(square));
    expect(q).toContain('(41.88000,-87.69000,41.91000,-87.65000)');
    expect(q).toContain('"shop"="deli"');
    expect(q).toContain('out center tags');
  });
  it('parses nodes and ways, skipping unnamed places', () => {
    const parsed = parseOverpass({
      elements: [
        { type: 'node', id: 1, lat: 41.9, lon: -87.66, tags: { name: 'Bari Foods', shop: 'deli', 'addr:housenumber': '1120', 'addr:street': 'West Grand Avenue' } },
        { type: 'way', id: 2, center: { lat: 41.901, lon: -87.661 }, tags: { name: 'Banh Mi Spot', amenity: 'fast_food', cuisine: 'vietnamese;banh_mi' } },
        { type: 'node', id: 3, lat: 41.9, lon: -87.66, tags: { shop: 'deli' } },
      ],
    });
    expect(parsed).toEqual([
      { id: 'node/1', name: 'Bari Foods', lat: 41.9, lng: -87.66, kind: 'Deli', address: '1120 West Grand Avenue', website: '' },
      { id: 'way/2', name: 'Banh Mi Spot', lat: 41.901, lng: -87.661, kind: 'Bánh mì', address: '', website: '' },
    ]);
  });
  it('normalizes names', () => {
    expect(normalizeName("Rosie's Sidekick Sandwich Shop")).toBe('rosie sidekick sandwich');
    expect(normalizeName('Café Crème & Co.')).toBe('creme');
  });
  it('drops shops on his lists, places outside the outline and duplicates', () => {
    const found = [
      other({ id: 'node/1', name: 'Red Star' }), // logged shop, by name
      other({ id: 'node/2', name: 'Potbelly Sandwich Shop', lat: 41.89 }), // chain he logged elsewhere
      other({ id: 'node/3', name: 'Next Door Deli', lat: 41.89601, lng: -87.67201 }), // within 40 m of Red Star
      other({ id: 'node/4', name: 'Outside Subs', lat: 41.95 }),
      other({ id: 'node/5', name: 'Fresh Hoagies' }),
      other({ id: 'way/6', name: 'Fresh Hoagies', lat: 41.9003 }), // same place as a building
      other({ id: 'node/7', name: 'Fresh Hoagies', lat: 41.89 }), // another branch, ~1 km away
      other({ id: 'node/8', name: 'Wish Deli' }), // on his wishlist
    ];
    expect(otherShopsInArea(found, square, fixture.shops).map((o) => o.id)).toEqual(['node/5', 'node/7']);
  });
});
