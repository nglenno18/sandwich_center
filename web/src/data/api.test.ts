import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixture } from '../domain/fixtures';
import { fetchGooglePlaces, fetchGooglePlacesByName, loadDataset, parseDataset, readCache } from './api';

const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

describe('api client (D10)', () => {
  beforeEach(() => localStorage.clear());

  it('parseDataset rejects error responses', () => {
    expect(() => parseDataset({ ok: false, error: 'boom' })).toThrow('boom');
    expect(() => parseDataset({ ok: true })).toThrow('Malformed');
  });

  it('first load: fetches, caches, reports fresh data', async () => {
    const calls: boolean[] = [];
    await loadDataset((_, fromCache) => calls.push(fromCache), () => {}, { url: 'https://x/exec', fetchFn: ok({ ok: true, ...fixture }) });
    expect(calls).toEqual([false]);
    expect(readCache()?.data.sandwiches).toHaveLength(fixture.sandwiches.length);
  });

  it('second load: shows cache first, then fresh', async () => {
    await loadDataset(() => {}, () => {}, { url: 'https://x/exec', fetchFn: ok({ ok: true, ...fixture }) });
    const calls: boolean[] = [];
    await loadDataset((_, fromCache) => calls.push(fromCache), () => {}, { url: 'https://x/exec', fetchFn: ok({ ok: true, ...fixture }) });
    expect(calls).toEqual([true, false]);
  });

  it('network failure keeps cached data and reports the error', async () => {
    await loadDataset(() => {}, () => {}, { url: 'https://x/exec', fetchFn: ok({ ok: true, ...fixture }) });
    const fail = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const calls: boolean[] = [];
    let err = '';
    await loadDataset((_, c) => calls.push(c), (e) => (err = e.message), { url: 'https://x/exec', fetchFn: fail });
    expect(calls).toEqual([true]);
    expect(err).toBe('offline');
  });

  it('adds action=all to the URL', async () => {
    const f = ok({ ok: true, ...fixture });
    await loadDataset(() => {}, () => {}, { url: 'https://x/exec', fetchFn: f });
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('https://x/exec?action=all');
  });
});

describe('Google Places search', () => {
  it('asks the Apps Script for a box and reads its places', async () => {
    const f = ok({ ok: true, places: [{ id: 'a' }] });
    expect(await fetchGooglePlaces({ south: 41.8, west: -88.1, north: 41.9, east: -88 }, 'https://x.test/exec', f)).toEqual([{ id: 'a' }]);
    const url = new URL((f as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(Object.fromEntries(url.searchParams)).toEqual({ action: 'places', south: '41.80000', west: '-88.10000', north: '41.90000', east: '-88.00000' });
  });
  it('searches by name, and answers empty with no API or an old script that ignores the action', async () => {
    const f = ok({ ok: true, places: [] });
    await fetchGooglePlacesByName('Rye', { lat: 41.79, lng: -88.01 }, 'https://x.test/exec', f);
    expect((f as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]).toContain('action=placesByName&q=Rye&lat=41.7900&lng=-88.0100');
    expect(await fetchGooglePlaces({ south: 1, west: 1, north: 2, east: 2 }, '', f)).toEqual([]);
    expect(await fetchGooglePlaces({ south: 1, west: 1, north: 2, east: 2 }, 'https://x.test/exec', ok({ ok: false, error: 'unknown action: places' }))).toEqual([]);
  });
});
