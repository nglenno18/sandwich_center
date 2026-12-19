import { describe, expect, it } from 'vitest';
import { fetchPlacesInBoxes, fetchRoute, fetchStopTimes, findPoint, OSRM_URL } from './route';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchRoute', () => {
  it('asks OSRM for a driving route and turns its line into lat/lng', async () => {
    let asked = '';
    const r = await fetchRoute({ lat: 41.8, lng: -87.6 }, { lat: 41.9, lng: -87.7 }, async (u) => {
      asked = String(u);
      return json({ code: 'Ok', routes: [{ duration: 900, distance: 12000, geometry: { coordinates: [[-87.6, 41.8], [-87.7, 41.9]] } }] });
    });
    expect(asked.startsWith(`${OSRM_URL}/route/v1/driving/-87.600000,41.800000;-87.700000,41.900000`)).toBe(true);
    expect(r).toEqual({ duration: 900, distance: 12000, line: [{ lat: 41.8, lng: -87.6 }, { lat: 41.9, lng: -87.7 }] });
  });
  it('throws when there is no route', async () => {
    await expect(fetchRoute({ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, async () => json({ code: 'NoRoute' }))).rejects.toThrow(/no driving route/);
  });
});

it('fetchStopTimes reads start→stop and stop→end times from the table, in batches', async () => {
  const urls: string[] = [];
  const stops = Array.from({ length: 45 }, (_, i) => ({ lat: 41.8 + i / 1000, lng: -87.6 }));
  const t = await fetchStopTimes({ lat: 41.8, lng: -87.6 }, { lat: 41.9, lng: -87.7 }, stops, async (u) => {
    urls.push(String(u));
    const n = new URL(String(u)).searchParams.get('sources')!.split(';').length - 1;
    // Row 0 is A: [A→B, A→stop...]; row j+1 is stop j: [stop→B, ...]
    return json({ code: 'Ok', durations: [[600, ...Array.from({ length: n }, (_, j) => 100 + j)], ...Array.from({ length: n }, (_, j) => [500 + j, ...Array(n).fill(0)])] });
  });
  expect(urls).toHaveLength(2);
  expect(new URL(urls[0]).searchParams.get('destinations')!.split(';')[0]).toBe('1');
  expect(t.fromStart).toHaveLength(45);
  expect(t.fromStart[0]).toBe(100);
  expect(t.toEnd[1]).toBe(501);
  expect(t.fromStart[40]).toBe(100); // first of the second batch
});

it('findPoint returns the first match as a point with a short name', async () => {
  const p = await findPoint('wrigley field', async () => json([{ lat: '41.948', lon: '-87.655', name: 'Wrigley Field', display_name: 'Wrigley Field, Chicago' }]));
  expect(p).toEqual({ lat: 41.948, lng: -87.655, name: 'Wrigley Field' });
  expect(await findPoint('nowhere', async () => json([]))).toBeNull();
});

it('fetchPlacesInBoxes searches each box and skips the ones that fail', async () => {
  const box = (n: number) => ({ south: n, west: -88, north: n + 0.1, east: -87.9 });
  let calls = 0;
  const r = await fetchPlacesInBoxes([box(41), box(41.1), box(41.2)], async () => {
    calls++;
    if (calls === 2) throw new Error('busy');
    return [{ id: `node/${calls}`, name: `Deli ${calls}`, lat: 41, lng: -88, kind: 'Deli', address: '', city: '', website: '' }];
  });
  expect(calls).toBe(3);
  expect(r.failed).toBe(1);
  expect(r.places.map((p) => p.name)).toEqual(['Deli 1', 'Deli 3']);
});
