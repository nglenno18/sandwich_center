import { describe, expect, it, vi } from 'vitest';
import { decodeJwt, loadSession, saveSession, sessionFromToken } from './auth';
import { postWrite, WriteError } from './write';

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
export const fakeToken = (payload: Record<string, unknown>) => `x.${b64(payload)}.sig`;

describe('session', () => {
  it('decodes a JWT payload', () => {
    expect(decodeJwt(fakeToken({ email: 'a@b.c', exp: 5 }))).toEqual({ email: 'a@b.c', exp: 5 });
    expect(decodeJwt('garbage')).toBeNull();
  });
  it('stores and expires sessions', () => {
    const s = sessionFromToken(fakeToken({ email: 'a@b.c', exp: 1000 }))!;
    saveSession(s, sessionStorage);
    expect(loadSession(500, sessionStorage)?.email).toBe('a@b.c');
    expect(loadSession(990, sessionStorage)).toBeNull(); // within a minute of expiry
    saveSession(null, sessionStorage);
    expect(loadSession(0, sessionStorage)).toBeNull();
  });
});

describe('postWrite', () => {
  const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  it('sends text/plain JSON with the token', async () => {
    const f = reply({ ok: true, email: 'a' });
    await postWrite({ action: 'whoami' }, 'tok', 'https://x/exec', f);
    const [, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers['Content-Type']).toMatch('text/plain');
    expect(JSON.parse(init.body)).toEqual({ idToken: 'tok', action: 'whoami' });
  });
  it('maps server errors to codes', async () => {
    await expect(postWrite({ action: 'whoami' }, 't', 'https://x', reply({ ok: false, error: 'This account is read-only', code: 'auth' })))
      .rejects.toMatchObject({ code: 'auth' });
    await expect(postWrite({ action: 'whoami' }, 't', 'https://x', reply({ ok: false, error: 'bad', code: 'input' })))
      .rejects.toBeInstanceOf(WriteError);
    const down = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    await expect(postWrite({ action: 'whoami' }, 't', 'https://x', down)).rejects.toMatchObject({ code: 'network' });
  });
});
