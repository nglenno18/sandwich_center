import { describe, expect, it, vi } from 'vitest';
import { handleGet, handlePost, type PostDeps } from './api';
import { fakeTables } from './fakes';

const claims = (email: string) => ({ aud: 'cid', email, email_verified: 'true', exp: 2000, iss: 'accounts.google.com' });
const deps: PostDeps = {
  config: { clientId: 'cid', ownerEmails: ['owner@example.com'] },
  now: () => 1000,
  fetchClaims: (tok) => (tok === 'owner' ? claims('owner@example.com') : tok === 'friend' ? claims('friend@example.com') : null),
  savePhoto: vi.fn(), geocode: vi.fn(), withLock: (fn) => fn(),
};
const post = (t: ReturnType<typeof fakeTables>, body: unknown) => handlePost(JSON.stringify(body), t, deps);
const approved = (t: ReturnType<typeof fakeTables>) => handleGet({ action: 'chains' }, t).chains;

describe('chain flags', () => {
  it("counts the owner's flag at once", () => {
    const t = fakeTables();
    expect(post(t, { idToken: 'owner', action: 'flagChain', data: { name: '  Honey Baked Ham ' } })).toEqual({ ok: true, status: 'approved' });
    expect(approved(t)).toEqual(['Honey Baked Ham']);
  });

  it("holds anyone else's flag until the owner approves it, and only the owner can review", () => {
    const t = fakeTables();
    expect(post(t, { idToken: 'friend', action: 'flagChain', data: { name: 'Mr. Submarine' } })).toEqual({ ok: true, status: 'pending' });
    expect(approved(t)).toEqual([]);
    expect(post(t, { idToken: 'friend', action: 'chains' })).toMatchObject({ ok: false, code: 'auth' });
    expect(post(t, { idToken: 'friend', action: 'reviewChain', data: { chain_id: 'mr submarine', approve: true } })).toMatchObject({ ok: false, code: 'auth' });
    const list = post(t, { idToken: 'owner', action: 'chains' }) as unknown as { chains: { chain_id: string; status: string; flagged_by: string }[] };
    expect(list.chains).toEqual([{ chain_id: 'mr submarine', name: 'Mr. Submarine', status: 'pending', flagged_by: 'friend@example.com', flagged_at: '1969-12-31' }]);
    expect(post(t, { idToken: 'owner', action: 'reviewChain', data: { chain_id: 'mr submarine', approve: true } })).toEqual({ ok: true, status: 'approved' });
    expect(approved(t)).toEqual(['Mr. Submarine']);
  });

  it('a rejected flag stays rejected when someone else flags it again, but the owner can still flag it', () => {
    const t = fakeTables();
    post(t, { idToken: 'friend', action: 'flagChain', data: { name: 'Bari Foods' } });
    post(t, { idToken: 'owner', action: 'reviewChain', data: { chain_id: 'bari foods', approve: false } });
    expect(post(t, { idToken: 'friend', action: 'flagChain', data: { name: "Bari Foods" } })).toEqual({ ok: true, status: 'rejected' });
    expect(post(t, { idToken: 'owner', action: 'flagChain', data: { name: 'Bari Foods' } })).toEqual({ ok: true, status: 'approved' });
    // Unhiding an approved chain puts the shop back.
    post(t, { idToken: 'owner', action: 'reviewChain', data: { chain_id: 'bari foods', approve: false } });
    expect(approved(t)).toEqual([]);
  });

  it('needs a signed-in Google account and a name', () => {
    const t = fakeTables();
    expect(post(t, { action: 'flagChain', data: { name: 'X Deli' } })).toMatchObject({ ok: false, code: 'auth' });
    expect(post(t, { idToken: 'friend', action: 'flagChain', data: { name: '  ' } })).toMatchObject({ ok: false, code: 'input' });
    expect(post(t, { idToken: 'owner', action: 'reviewChain', data: { chain_id: 'nope', approve: true } })).toMatchObject({ ok: false, code: 'input' });
  });
});
