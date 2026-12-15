import { describe, expect, it, vi } from 'vitest';
import { handlePost, type PostDeps } from './api';
import { fakeTables } from './fakes';
import { readDataset, upsert } from './store';

function deps(over: Partial<PostDeps> = {}): PostDeps {
  return {
    config: { clientId: 'cid', ownerEmails: ['owner@example.com'] },
    now: () => 1000,
    fetchClaims: (tok) => (tok === 'good'
      ? { aud: 'cid', email: 'owner@example.com', email_verified: 'true', exp: 2000, iss: 'accounts.google.com' }
      : tok === 'friend' ? { aud: 'cid', email: 'friend@example.com', email_verified: 'true', exp: 2000, iss: 'accounts.google.com' } : null),
    savePhoto: vi.fn(() => 'photo-1'),
    geocode: vi.fn(() => ({ lat: 1, lng: 2, formatted_address: '1 Main St', neighborhood: 'Loop', locality: 'Chicago' })),
    withLock: (fn) => fn(),
    ...over,
  };
}

const post = (body: unknown, d = deps(), t = fakeTables()) => handlePost(JSON.stringify(body), t, d);

describe('handlePost (R28, R29, R34)', () => {
  it('requires a valid owner token for every action', () => {
    expect(post({ action: 'whoami' })).toMatchObject({ ok: false, code: 'auth' });
    expect(post({ idToken: 'friend', action: 'whoami' })).toMatchObject({ ok: false, code: 'auth', error: 'This account is read-only' });
    expect(post({ idToken: 'good', action: 'whoami' })).toEqual({ ok: true, email: 'owner@example.com' });
  });

  it('saves a visit', () => {
    const t = fakeTables();
    upsert(t.Shops, 'Shops', [{ shop_id: 's', name: 'S', status: 'visited' }]);
    const r = post({ idToken: 'good', action: 'saveVisit', data: { shop_id: 's', sandwich: { name: 'Club' }, visit: { date: '2026-12-15', overall: 7 } } }, deps(), t);
    expect(r).toMatchObject({ ok: true, visit_id: 's-club-1' });
    expect(readDataset(t).visits).toHaveLength(1);
  });

  it('reports input errors without throwing', () => {
    expect(post({ idToken: 'good', action: 'saveVisit', data: { sandwich: { name: 'x' }, visit: { date: '2026-12-15' } } })).toMatchObject({ ok: false, code: 'input' });
  });

  it('uploads photos with type and size checks', () => {
    const d = deps();
    expect(post({ idToken: 'good', action: 'uploadPhoto', data: { mime_type: 'image/jpeg', base64: 'abcd' } }, d)).toEqual({ ok: true, photo_id: 'photo-1' });
    expect(post({ idToken: 'good', action: 'uploadPhoto', data: { mime_type: 'text/html', base64: 'abcd' } }, d)).toMatchObject({ ok: false, code: 'input' });
  });

  it('geocodes an address', () => {
    expect(post({ idToken: 'good', action: 'geocode', data: { query: '1 Main' } })).toMatchObject({ ok: true, lat: 1, neighborhood: 'Loop' });
  });

  it('rejects bad JSON and unknown actions', () => {
    expect(handlePost('{', fakeTables(), deps())).toMatchObject({ ok: false, error: 'Bad JSON' });
    expect(post({ idToken: 'good', action: 'drop' })).toMatchObject({ ok: false });
  });
});
