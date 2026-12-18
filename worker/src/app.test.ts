import { describe, expect, it } from 'vitest';
import type { Cell } from '../../apps-script/src/rows';
import type { TabName } from '../../apps-script/src/schema';
import { handleApi, route, type Deps, type LogStore } from './app';

function memoryStore() {
  const tabs = new Map<string, Partial<Record<TabName, Cell[][]>>>();
  const photos = new Map<string, { user: string; mime: string; bytes: Uint8Array }>();
  const store: LogStore = {
    loadTabs: async (u) => JSON.parse(JSON.stringify(tabs.get(u) ?? {})),
    saveTabs: async (u, t) => { tabs.set(u, { ...tabs.get(u), ...JSON.parse(JSON.stringify(t)) }); },
    putPhoto: async (user, id, mime, bytes) => { photos.set(id, { user, mime, bytes }); },
    getPhoto: async (id) => photos.get(id) ?? null,
  };
  return { store, tabs, photos };
}

const claims = (email: string) => ({ aud: 'cid', email, email_verified: 'true', exp: 2000, iss: 'accounts.google.com' });
function deps(store: LogStore): Deps {
  let n = 0;
  return {
    store,
    clientId: 'cid',
    fetchClaims: async (tok) => (tok === 'ann' ? claims('ann@example.com') : tok === 'bob' ? claims('Bob@example.com') : tok === 'other-app' ? { ...claims('x@example.com'), aud: 'nope' } : null),
    geocode: async (q) => (q === 'nowhere' ? null : { lat: 41.9, lng: -87.6, formatted_address: '1 Main St', neighborhood: 'Loop', locality: 'Chicago' }),
    now: () => 1000,
    newId: () => `id${++n}`,
  };
}
const call = (d: Deps, body: unknown) => handleApi(JSON.stringify(body), d);

describe('each person gets their own log', () => {
  it('needs a valid Google sign-in for everything', async () => {
    const d = deps(memoryStore().store);
    expect(await call(d, { action: 'all' })).toMatchObject({ ok: false, code: 'auth' });
    expect(await call(d, { idToken: 'other-app', action: 'all' })).toMatchObject({ ok: false, code: 'auth' });
    expect(await call(d, { idToken: 'bob', action: 'whoami' })).toEqual({ ok: true, email: 'bob@example.com' });
  });

  it('a new log is empty, with the starting bread and meat lists', async () => {
    const r = await call(deps(memoryStore().store), { idToken: 'ann', action: 'all' });
    expect(r).toMatchObject({ ok: true, shops: [], sandwiches: [], visits: [] });
    expect((r.lists as { bread: string[] }).bread.length).toBeGreaterThan(0);
  });

  it('saves a sandwich to your log only', async () => {
    const m = memoryStore();
    const d = deps(m.store);
    const saved = await call(d, { idToken: 'ann', action: 'saveVisit', data: {
      new_shop: { name: 'Corner Deli', address: '1 Main St', lat: 41.9, lng: -87.6, geography: 'Loop', chain: 'local' },
      sandwich: { name: 'Italian', bread: 'Hoagie' }, visit: { date: '2026-12-18', overall: 8 },
    } });
    expect(saved).toMatchObject({ ok: true });
    const ann = await call(d, { idToken: 'ann', action: 'all' });
    expect(ann.sandwiches).toHaveLength(1);
    expect(ann.shops).toMatchObject([{ name: 'Corner Deli' }]);
    expect((await call(d, { idToken: 'bob', action: 'all' })).sandwiches).toHaveLength(0);
    expect([...m.tabs.keys()]).toEqual(['ann@example.com']);
  });

  it('does not save anything when a write is refused', async () => {
    const m = memoryStore();
    expect(await call(deps(m.store), { idToken: 'ann', action: 'saveVisit', data: { sandwich: { name: 'x' }, visit: {} } })).toMatchObject({ ok: false, code: 'input' });
    expect(m.tabs.size).toBe(0);
  });

  it('keeps photos and serves them back', async () => {
    const m = memoryStore();
    const d = deps(m.store);
    const up = await call(d, { idToken: 'ann', action: 'uploadPhoto', data: { mime_type: 'image/jpeg', base64: btoa('jpegbytes') } });
    expect(up).toEqual({ ok: true, photo_id: 'cf-id1' });
    expect(m.photos.get('cf-id1')?.user).toBe('ann@example.com');
    const res = await route(new Request('https://x.dev/api/photo/cf-id1'), d);
    expect(res?.headers.get('content-type')).toBe('image/jpeg');
    expect(await res?.text()).toBe('jpegbytes');
    expect((await route(new Request('https://x.dev/api/photo/nope'), d))?.status).toBe(404);
    expect(await call(d, { idToken: 'ann', action: 'uploadPhoto', data: { mime_type: 'text/html', base64: 'abcd' } })).toMatchObject({ ok: false, code: 'input' });
  });

  it('looks up addresses', async () => {
    const d = deps(memoryStore().store);
    expect(await call(d, { idToken: 'ann', action: 'geocode', data: { query: '1 Main' } })).toMatchObject({ ok: true, neighborhood: 'Loop' });
    expect(await call(d, { idToken: 'ann', action: 'geocode', data: { query: 'nowhere' } })).toMatchObject({ ok: false });
  });

  it('leaves other paths to the web app', async () => {
    const d = deps(memoryStore().store);
    expect(await route(new Request('https://x.dev/'), d)).toBeNull();
    expect(await route(new Request('https://x.dev/assets/app.js'), d)).toBeNull();
    const photos = await route(new Request('https://x.dev/api?action=shopPhotos&shop_id=a'), d);
    expect(await photos?.json()).toEqual({ ok: true, photos: [], enabled: false });
  });
});
