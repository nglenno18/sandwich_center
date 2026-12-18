import { describe, expect, it } from 'vitest';
import { checkClaims } from './auth';

const cfg = { clientId: 'client-1', ownerEmails: ['owner@example.com'] };
const now = 1_000_000;
const good = { aud: 'client-1', email: 'Owner@example.com', email_verified: 'true', exp: String(now + 60), iss: 'https://accounts.google.com' };

describe('checkClaims (R29)', () => {
  it('accepts the owner', () => expect(checkClaims(good, cfg, now)).toBe('owner@example.com'));
  it('rejects another account', () => expect(() => checkClaims({ ...good, email: 'friend@example.com' }, cfg, now)).toThrow('read-only'));
  it('rejects wrong audience', () => expect(() => checkClaims({ ...good, aud: 'other' }, cfg, now)).toThrow('another app'));
  it('rejects expired tokens', () => expect(() => checkClaims({ ...good, exp: now - 1 }, cfg, now)).toThrow('expired'));
  it('rejects unverified email', () => expect(() => checkClaims({ ...good, email_verified: 'false' }, cfg, now)).toThrow('verified'));
  it('rejects other issuers', () => expect(() => checkClaims({ ...good, iss: 'evil.com' }, cfg, now)).toThrow('Google'));
  it('rejects missing token or config', () => {
    expect(() => checkClaims(null, cfg, now)).toThrow('Invalid');
    expect(() => checkClaims(good, { clientId: '', ownerEmails: [] }, now)).toThrow('missing');
  });
});

describe('checkClaims for the Cloudflare Worker (anyone gets their own log)', () => {
  const open = { clientId: 'client-1', ownerEmails: [], anyone: true };
  it('accepts any verified Google account', () => expect(checkClaims({ ...good, email: 'Friend@example.com' }, open, now)).toBe('friend@example.com'));
  it('still checks the token', () => {
    expect(() => checkClaims({ ...good, aud: 'other' }, open, now)).toThrow('another app');
    expect(() => checkClaims({ ...good, email_verified: false }, open, now)).toThrow('verified');
  });
});
