import { useCallback, useEffect, useState } from 'preact/hooks';
import { API_URL } from './api';
import { postWrite, WriteError } from './write';

export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const KEY = 'sandwich-log:auth:v1';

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

export function loadSession(now = Date.now() / 1000, storage: Storage = sessionStorage): Session | null {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? 'null') as Session | null;
    return s && s.exp - 60 > now ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null, storage: Storage = sessionStorage) {
  if (s) storage.setItem(KEY, JSON.stringify(s));
  else storage.removeItem(KEY);
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(cfg: { client_id: string; callback: (r: { credential: string }) => void; auto_select?: boolean }): void;
          renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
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

export type AuthStatus = 'signed-out' | 'checking' | 'owner' | 'read-only';

export interface Auth {
  status: AuthStatus;
  session: Session | null;
  error: string | null;
  signIn: (token: string) => void;
  signOut: () => void;
}

/** Sign-in state. Edit controls show only after the server confirms this account is the owner (R29). */
export function useAuth(): Auth {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [status, setStatus] = useState<AuthStatus>(() => (loadSession() ? 'checking' : 'signed-out'));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) { setStatus('signed-out'); return; }
    let live = true;
    setStatus('checking');
    postWrite({ action: 'whoami' }, session.token, API_URL)
      .then(() => live && setStatus('owner'))
      .catch((e: Error) => {
        if (!live) return;
        if (e instanceof WriteError && e.code === 'auth') {
          setStatus(e.message.includes('read-only') ? 'read-only' : 'signed-out');
          if (!e.message.includes('read-only')) { saveSession(null); setSession(null); }
        } else {
          setStatus('owner'); // offline: trust the cached session; the server still checks every write
        }
        setError(e.message);
      });
    return () => { live = false; };
  }, [session]);

  const signIn = useCallback((token: string) => {
    const s = sessionFromToken(token);
    if (!s) { setError('Sign-in failed'); return; }
    saveSession(s);
    setError(null);
    setSession(s);
  }, []);
  const signOut = useCallback(() => {
    saveSession(null);
    setSession(null);
    window.google?.accounts.id.disableAutoSelect();
  }, []);
  return { status, session, error, signIn, signOut };
}
