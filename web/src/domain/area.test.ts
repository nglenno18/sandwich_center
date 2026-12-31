import { describe, expect, it } from 'vitest';
import chicago from '../data/chicago-neighborhoods.json';
import {
  areaQuery, isSandwichPlace, matchCityNeighborhood, circleAround, geometryBbox, mergeFound, normalizeName, otherShopsInArea, overpassQuery, parseOverpass, pickBoundary, pointInArea,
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
    expect(q).not.toContain('italian_beef');
    expect(q).not.toMatch(/potbelly|brand/i);
  });
  it('parses nodes and ways, skipping unnamed places', () => {
    const parsed = parseOverpass({
      elements: [
        { type: 'node', id: 1, lat: 41.9, lon: -87.66, tags: { name: 'Bari Foods', shop: 'deli', 'addr:housenumber': '1120', 'addr:street': 'West Grand Avenue' } },
        { type: 'way', id: 2, center: { lat: 41.901, lon: -87.661 }, tags: { name: 'Banh Mi Spot', amenity: 'fast_food', cuisine: 'vietnamese;banh_mi' } },
        { type: 'node', id: 3, lat: 41.9, lon: -87.66, tags: { shop: 'deli' } },
        { type: 'node', id: 4, lat: 41.9, lon: -87.66, tags: { name: 'Sub Hub', amenity: 'fast_food', brand: 'Sub Hub', cuisine: 'sandwich' } },
        { type: 'node', id: 5, lat: 41.9, lon: -87.66, tags: { name: "Jimmy John's", amenity: 'fast_food', cuisine: 'sandwich' } },
        { type: 'node', id: 6, lat: 41.9, lon: -87.66, tags: { name: 'Johnnie Beef', amenity: 'fast_food', cuisine: 'italian_beef' } },
      ],
    });
    expect(parsed).toEqual([
      { id: 'node/1', name: 'Bari Foods', lat: 41.9, lng: -87.66, venue: 'deli', kind: 'Deli', address: '1120 West Grand Avenue', website: '' },
      { id: 'way/2', name: 'Banh Mi Spot', lat: 41.901, lng: -87.661, venue: 'fast_food', kind: 'Bánh mì', address: '', website: '', cuisine: 'vietnamese;banh_mi' },
      { id: 'node/4', name: 'Sub Hub', lat: 41.9, lng: -87.66, venue: 'sandwich_shop', kind: 'Sandwiches', address: '', website: '', chain: true, cuisine: 'sandwich' },
      { id: 'node/5', name: "Jimmy John's", lat: 41.9, lng: -87.66, venue: 'sandwich_shop', kind: 'Sandwiches', address: '', website: '', chain: true, cuisine: 'sandwich' },
    ]); // branded and known chains are kept, marked as chains
  });
  it('keeps real sandwich places and drops cafés and diners that only list sandwiches', () => {
    const keep = (tags: Record<string, string>) => isSandwichPlace({ name: 'X', ...tags });
    expect(keep({ shop: 'deli' })).toBe(true);
    expect(keep({ name: "Tony's Italian Deli", amenity: 'restaurant' })).toBe(true);
    // No Italian beef stands, unless they're really a deli.
    expect(keep({ name: 'Mr. Beef', amenity: 'fast_food' })).toBe(false);
    expect(keep({ name: 'Johnnie Beef', amenity: 'fast_food', cuisine: 'italian_beef' })).toBe(false);
    expect(keep({ name: 'Beef & Deli', amenity: 'fast_food' })).toBe(true);
    expect(keep({ amenity: 'fast_food', cuisine: 'sandwich' })).toBe(true);
    expect(keep({ amenity: 'restaurant', cuisine: 'italian;deli' })).toBe(true);
    expect(keep({ amenity: 'fast_food', cuisine: 'vietnamese;banh_mi' })).toBe(true);
    expect(keep({ name: 'Allen Cafe', amenity: 'cafe', cuisine: 'coffee_shop;sandwich' })).toBe(false);
    expect(keep({ name: 'Allen Cafe', amenity: 'cafe', cuisine: 'sandwich' })).toBe(false);
    expect(keep({ name: 'Corner Diner', amenity: 'restaurant', cuisine: 'american;breakfast;sandwich' })).toBe(false);
    expect(keep({ name: 'Bean Bar', amenity: 'restaurant', cuisine: 'coffee_shop;sandwich' })).toBe(false);
    // Wider net for suburbs: beef stands, hot dog stands, sub shops, Italian markets, fast food that lists sandwiches.
    expect(keep({ name: "Al's Beef", amenity: 'fast_food' })).toBe(false);
    expect(keep({ name: 'Gina Hot Dogs', amenity: 'fast_food', cuisine: 'hot_dog' })).toBe(false);
    expect(keep({ name: 'Dog House', amenity: 'fast_food', cuisine: 'hot_dog;sandwich' })).toBe(false);
    expect(keep({ name: 'Happy Burger', amenity: 'fast_food', cuisine: 'burger;sandwich' })).toBe(false);
    expect(keep({ name: "Fatso's", amenity: 'fast_food', cuisine: 'burger;hot_dog;italian_beef' })).toBe(false);
    expect(keep({ name: "Fatso's", amenity: 'fast_food', cuisine: 'burger;hot_dog' })).toBe(false);
    expect(keep({ name: 'Beef & Burger Shack', amenity: 'fast_food' })).toBe(false);
    expect(keep({ name: 'Grandpa Subs', amenity: 'fast_food' })).toBe(true);
    expect(keep({ name: 'Lucky Italian Market', shop: 'convenience' })).toBe(true);
    expect(keep({ name: 'Burger Barn', amenity: 'fast_food', cuisine: 'burger;sandwich' })).toBe(false);
    expect(keep({ name: 'Suburban Grill', amenity: 'restaurant', cuisine: 'american' })).toBe(false);
    expect(keep({ name: 'Delight Bakery', amenity: 'cafe' })).toBe(false);
  });
  it('normalizes names', () => {
    expect(normalizeName("Rosie's Sidekick Sandwich Shop")).toBe('rosie sidekick sandwich');
    expect(normalizeName('Café Crème & Co.')).toBe('creme');
  });
  it('prefers the nearby OpenStreetMap twin and deduplicates each branch separately', () => {
    const osm = other({ id: 'node/1', name: 'Market Deli', hours: 'Mo-Fr 09:00-17:00' });
    const twin = other({ id: 'google/1', source: 'google', name: 'The Market Sandwich Shop', city: 'Town', lat: 41.9003 });
    const branch = other({ id: 'google/2', source: 'google', name: 'Market Deli', lat: 41.89 });
    const duplicate = other({ id: 'google/3', source: 'google', name: 'Márket', lat: 41.8903 });
    const merged = mergeFound([osm], [twin, branch, duplicate, branch]);
    expect(merged).toEqual([{ ...osm, city: 'Town' }, branch, duplicate]);
    expect(otherShopsInArea(merged, square, []).map((o) => o.id)).toEqual(['node/1', 'google/2']);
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

describe('Chicago neighborhood outlines', () => {
  const names = Object.keys(chicago);
  it('has the city neighborhoods he logs, under his spelling', () => {
    for (const a of ['Bucktown', 'Wicker Park', 'Wrigleyville', 'West Loop', 'Greektown', 'Old Town', 'River North', 'Lincoln Park', 'Logan Square', 'West Town', 'Loop', 'Uptown']) {
      expect(matchCityNeighborhood(a, names), a).toBe(a);
    }
    expect(matchCityNeighborhood('Lakeview', names)).toBe('Lake View');
    expect(matchCityNeighborhood('Darien', names)).toBeNull();
  });
  it('Bucktown outline contains a Bucktown address (Damen & Webster)', () => {
    const g = (chicago as unknown as Record<string, AreaGeometry>).Bucktown;
    expect(pointInArea({ lat: 41.9214, lng: -87.6778 }, g)).toBe(true);
    expect(pointInArea({ lat: 41.9095, lng: -87.6776 }, g)).toBe(false); // Wicker Park, south of Bloomingdale
  });
});
