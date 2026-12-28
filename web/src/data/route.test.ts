import { describe, expect, it } from 'vitest';
import { fetchSandwichPlacesAlong } from './osm';
import { fetchRoute, fetchStopTimes, findPoint, OSRM_URL } from './route';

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

describe('fetchSandwichPlacesAlong', () => {
  const box = (n: number) => ({ south: n, west: -88, north: n + 0.1, east: -87.9 });
  const deli = (id: number, lat: number) => ({ type: 'node', id, lat, lon: -87.95, tags: { name: `Deli ${id}`, cuisine: 'sandwich' } });

  it('asks OpenStreetMap once for every box, and Google for each box at the same time', async () => {
    let osm = 0, google = 0, body = '';
    const r = await fetchSandwichPlacesAlong([box(41), box(41.1), box(41.2)], { fetchFn: async (_u, init) => {
      osm++;
      body = decodeURIComponent(String(init?.body));
      return json({ elements: [deli(1, 41.05), deli(2, 41.25)] });
    }, google: async () => { google++; return []; } });
    expect(osm).toBe(1);
    expect(google).toBe(3);
    expect(body).toContain('(41.0000,-88.0000,41.1000,-87.9000)');
    expect(body).toContain('(41.2000,-88.0000,41.3000,-87.9000)');
    expect(r.failed).toBe(false);
    expect(r.places.map((p) => p.name).sort()).toEqual(['Deli 1', 'Deli 2']);
  });

  it('gives up on a server that hangs, and says it failed', async () => {
    const never = () => new Promise<never>(() => {});
    const r = await fetchSandwichPlacesAlong([box(41)], { fetchFn: never, google: never, ms: 50 });
    expect(r).toEqual({ places: [], failed: true });
  });
});

it('cancelling a trip stops the current timing request and prevents later batches', async () => {
  const trip = new AbortController();
  const a = { lat: 41.8, lng: -87.6 }, b = { lat: 41.9, lng: -87.7 };
  let calls = 0;
  const times = fetchStopTimes(a, b, Array(45).fill(a), async (_, init) => {
    calls++;
    trip.abort();
    if (init?.signal?.aborted) throw init.signal.reason;
    return json({ code: 'Ok', durations: [[0]] });
  }, { signal: trip.signal });
  await expect(times).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls).toBe(1);
});

it('publishes usable road times before the last batch returns, preserving nulls', async () => {
  const a = { lat: 41.8, lng: -87.6 }, b = { lat: 41.9, lng: -87.7 };
  let calls = 0;
  const first: (number | null)[] = [];
  const all = await fetchStopTimes(a, b, Array.from({ length: 41 }, (_, i) => ({ ...a, lat: a.lat + i / 1000 })), async () => {
    if (++calls === 2) {
      expect(first).toEqual([300, null]);
      return json({ code: 'Ok', durations: [[600, 400], [200, 0]] });
    }
    return json({ code: 'Ok', durations: [[600, 300, null], [300, 0], [null, 0]] });
  }, { onProgress: (times) => first.push(...times.fromStart.slice(0, 2)) });
  expect(all.fromStart[40]).toBe(400);
});

it('aborts a hanging discovery instead of letting it start another fallback server', async () => {
  const seen: (AbortSignal | undefined | null)[] = [];
  await fetchSandwichPlacesAlong([{ south: 41, west: -88, north: 41.1, east: -87.9 }], { fetchFn: (_, init) => {
    seen.push(init?.signal);
    return new Promise<never>(() => {});
  }, google: async () => [], ms: 30 });
  expect(seen.map((s) => s?.aborted)).toEqual([true]);
});
