import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixture } from '../domain/fixtures';
import { loadDataset, parseDataset, readCache } from './api';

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
