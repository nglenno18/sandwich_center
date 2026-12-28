import { describe, expect, it } from 'vitest';
import { areaCandidates, canSearchMap, corridorCandidates, detourMinutes, directionsWithStop, lineKm, nearestOnLine, routeBoxes, sortStops, thinLine, trafficFactor } from './detour';

// A straight drive north along a longitude, about 11 km.
const line = [{ lat: 41.8, lng: -87.65 }, { lat: 41.85, lng: -87.65 }, { lat: 41.9, lng: -87.65 }];

describe('nearestOnLine', () => {
  it('measures how far off and how far along a point is', () => {
    const r = nearestOnLine({ lat: 41.85, lng: -87.638 }, line); // ~1 km east of the middle
    expect(r.offKm).toBeGreaterThan(0.9);
    expect(r.offKm).toBeLessThan(1.1);
    expect(r.alongKm).toBeCloseTo(lineKm(line) / 2, 0);
  });
  it('clamps to the ends', () => {
    expect(nearestOnLine({ lat: 41.7, lng: -87.65 }, line).alongKm).toBe(0);
  });
});

it('corridorCandidates keeps shops near the route, nearest first, up to a cap', () => {
  const items = [
    { id: 'far', lat: 41.85, lng: -87.4 },
    { id: 'near', lat: 41.86, lng: -87.651 },
    { id: 'mid', lat: 41.82, lng: -87.62 },
  ];
  expect(corridorCandidates(items, line).map((c) => c.id)).toEqual(['near', 'mid']);
  expect(corridorCandidates(items, line, 1).map((c) => c.id)).toEqual(['near']);
});

it('corridorCandidates spreads a capped list along the whole route, not just a busy start', () => {
  const road = [{ lat: 41.8, lng: -87.8 }, { lat: 41.8, lng: -87.6 }]; // about 16 km east-west
  const downtown = Array.from({ length: 50 }, (_, i) => ({ id: `d${i}`, lat: 41.8 + i * 0.00001, lng: -87.6 }));
  const middle = [{ id: 'm1', lat: 41.81, lng: -87.7 }, { id: 'm2', lat: 41.81, lng: -87.75 }];
  const got = corridorCandidates([...downtown, ...middle], road, 10).map((c) => c.id);
  expect(got).toHaveLength(10);
  expect(got).toContain('m1');
  expect(got).toContain('m2');
});

it('detourMinutes is the extra time over the direct drive, never negative', () => {
  expect(detourMinutes(1200, [300, 600, null, 1000], [1080, 900, 100, 100])).toEqual([3, 5, null, 0]);
  // In traffic, with the stop itself: 1 extra router minute becomes 1.45 + 4 ≈ 5.
  expect(detourMinutes(1200, [600], [660], 1.45, 4)).toEqual([5]);
});

it('trafficFactor is heavier in weekday rush hours', () => {
  expect(trafficFactor(new Date(2026, 11, 21, 17, 30))).toBeGreaterThan(trafficFactor(new Date(2026, 11, 19, 14, 0))); // Mon 5:30 PM vs Sat 2 PM
  expect(trafficFactor(new Date(2026, 11, 19, 14, 0)) * 48).toBeGreaterThan(65); // his 48 min Saturday drive took 69
});

it('thinLine keeps both ends and at most max points', () => {
  const long = Array.from({ length: 500 }, (_, i) => ({ lat: 41 + i / 1000, lng: -87 }));
  const t = thinLine(long, 50);
  expect(t).toHaveLength(50);
  expect(t[0]).toBe(long[0]);
  expect(t[49]).toBe(long[499]);
});

it('sortStops orders by extra minutes or along the route', () => {
  const s = [
    { name: 'B', minutes: 8, alongKm: 1 },
    { name: 'A', minutes: 3, alongKm: 9 },
    { name: 'C', minutes: 3, alongKm: 4 },
  ];
  expect(sortStops(s, 'detour').map((x) => x.name)).toEqual(['C', 'A', 'B']);
  expect(sortStops(s, 'route').map((x) => x.name)).toEqual(['B', 'C', 'A']);
});

it('directionsWithStop puts the shop on the way in Google Maps', () => {
  const url = new URL(directionsWithStop({ lat: 41.8, lng: -87.6 }, { lat: 41.9, lng: -87.7 }, { lat: 41.85, lng: -87.65 }));
  expect(url.searchParams.get('waypoints')).toBe('41.850000,-87.650000');
  expect(url.searchParams.get('travelmode')).toBe('driving');
});

it('routeBoxes covers a long route in padded pieces', () => {
  const long = Array.from({ length: 101 }, (_, i) => ({ lat: 41.6 + i * 0.004, lng: -87.65 })); // ~44 km north
  const boxes = routeBoxes(long, 8, 2.5);
  expect(boxes.length).toBeGreaterThanOrEqual(5);
  expect(boxes.length).toBeLessThanOrEqual(6);
  // Every point of the route is inside some box, with room on both sides.
  for (const p of long) expect(boxes.some((b) => p.lat >= b.south && p.lat <= b.north && p.lng - 0.02 > b.west && p.lng + 0.02 < b.east)).toBe(true);
  expect(routeBoxes([{ lat: 41.9, lng: -87.6 }])).toHaveLength(1);
});

describe('visible-map candidates', () => {
  const box = { south: 41.6, north: 42, west: -88.1, east: -87.5 };
  it('covers the full box before dense clusters and keeps later pages without a corridor cutoff', () => {
    const cluster = Array.from({ length: 90 }, (_, n) => ({ id: 'local' + n, lat: 41.85, lng: -87.65 }));
    const places = [...cluster, { id: 'far', lat: 41.65, lng: -88 }, { id: 'out', lat: 41.59, lng: -88 },
      { id: 'start', ...line[0] }, { id: 'end', ...line[2] }];
    const result = areaCandidates(places, box, line[0], line[2]);
    expect(result.slice(0, 2).map((x) => x.id)).toContain('far');
    expect(result).toHaveLength(91);
  });

  it('rejects invalid and overly broad views before asking the map providers', () => {
    expect(canSearchMap(box)).toBe(true);
    expect(canSearchMap({ ...box, east: -81 })).toBe(false);
    expect(canSearchMap({ ...box, north: box.south })).toBe(false);
    expect(canSearchMap({ ...box, west: NaN })).toBe(false);
  });
});
