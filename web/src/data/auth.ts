import { useCallback, useEffect, useState } from 'preact/hooks';
import { API_URL } from './api';
import { postWrite, WriteError } from './write';

export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const KEY = 'sandwich-log:auth:v1';
/** Set after a sign-in, so an expired session can be renewed silently with Google One Tap. */
const HINT = 'sandwich-log:auth:hint';

const local = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

export interface Session {
  token: string;
  email: string;
  exp: number; // seconds
}

export function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    return JSON.parse(decodeURIComponent(escape(json)));
  } catch {
    return null;
  }
}

export function sessionFromToken(token: string): Session | null {
  const p = decodeJwt(token);
  if (!p || typeof p.exp !== 'number') return null;
  return { token, email: String(p.email ?? ''), exp: p.exp };
}

/** Kept in localStorage so the installed app stays signed in after it's closed (Google tokens last about an hour). */
export function loadSession(now = Date.now() / 1000, storage: Storage | undefined = local()): Session | null {
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null') as Session | null;
    return s && s.exp - 60 > now ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null, storage: Storage | undefined = local()) {
  if (s) storage?.setItem(KEY, JSON.stringify(s));
  else storage?.removeItem(KEY);
}

export function hasSignedInBefore(storage: Storage | undefined = local()): boolean {
  return storage?.getItem(HINT) === '1';
}

export function setSignedInBefore(on: boolean, storage: Storage | undefined = local()) {
  if (on) storage?.setItem(HINT, '1');
  else storage?.removeItem(HINT);
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(cfg: { client_id: string; callback: (r: { credential: string }) => void; auto_select?: boolean }): void;
          renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
          prompt(): void;
          disableAutoSelect(): void;
        };
      };
    };
  }
}

let gisLoading: Promise<void> | null = null;
export function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  gisLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
  return gisLoading;
}

/** owner: edits the owner's Google Sheet. member: anyone else signed in, with their own log in the Cloudflare database. */
export type AuthStatus = 'signed-out' | 'checking' | 'owner' | 'member';
const ROLE = 'sandwich-log:auth:role';
/** What the server last said this device's signed-in account is. */
export const lastRole = (): string | null => local()?.getItem(ROLE) ?? null;

export interface Auth {
  status: AuthStatus;
  session: Session | null;
  error: string | null;
  signIn: (token: string) => void;
  signOut: () => void;
  /** Drop a token the server refused, but keep trying to renew it silently. */
  expire: () => void;
}

/**
 * Sign-in state. The owner's Apps Script says whether this account is the owner (R29); any other Google account
 * is a member with a log of their own. The answer is remembered, so the right log loads while offline.
 */
export function useAuth(): Auth {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [status, setStatus] = useState<AuthStatus>(() => (loadSession() ? 'checking' : 'signed-out'));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) { setStatus('signed-out'); return; }
    let live = true;
    setStatus('checking');
    postWrite({ action: 'whoami' }, session.token, API_URL)
      .then(() => { if (live) { setStatus('owner'); local()?.setItem(ROLE, 'owner'); } })
      .catch((e: Error) => {
        if (!live) return;
        if (e instanceof WriteError && e.code === 'auth') {
          const member = e.message.includes('read-only');
          setStatus(member ? 'member' : 'signed-out');
          if (member) { local()?.setItem(ROLE, 'member'); return; }
          saveSession(null); setSession(null);
        } else {
          // Offline: trust the cached session and the last answer; the server still checks every write.
          setStatus(local()?.getItem(ROLE) === 'member' ? 'member' : 'owner');
        }
        setError(e.message);
      });
    return () => { live = false; };
  }, [session]);

  const signIn = useCallback((token: string) => {
    const s = sessionFromToken(token);
    if (!s) { setError('Sign-in failed'); return; }
    saveSession(s);
    setSignedInBefore(true);
    setError(null);
    setSession(s);
  }, []);

  // Signed in before but the token ran out: ask Google One Tap for a fresh one without a click.
  // Also renew a few minutes before the current one expires.
  useEffect(() => {
    if (!CLIENT_ID || !hasSignedInBefore()) return;
    const renew = () => loadGis().then(() => {
      const id = window.google?.accounts.id;
      if (!id) return;
      id.initialize({ client_id: CLIENT_ID, callback: (r) => signIn(r.credential), auto_select: true });
      id.prompt();
    }).catch(() => {});
    if (!session) { renew(); return; }
    const ms = (session.exp - 300) * 1000 - Date.now();
    const t = setTimeout(renew, Math.max(ms, 0));
    return () => clearTimeout(t);
  }, [session, signIn]);

  const signOut = useCallback(() => {
    saveSession(null);
    local()?.removeItem(ROLE);
    setSignedInBefore(false);
    setSession(null);
    window.google?.accounts.id.disableAutoSelect();
  }, []);
  const expire = useCallback(() => {
    saveSession(null);
    setSession(null);
  }, []);
  return { status, session, error, signIn, signOut, expire };
}
