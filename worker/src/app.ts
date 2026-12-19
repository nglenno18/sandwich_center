/**
 * Each person's own sandwich log, for anyone who signs in with Google (the owner's log stays in his Google Sheet).
 * The same request handlers as the Apps Script run here: a person's tabs are loaded from the database into memory,
 * the handler works on them exactly as it does on Sheet tabs, and any tab it changed is saved back.
 */
import { handleGet, handlePost, type ApiResponse } from '../../apps-script/src/api';
import { AuthError, checkClaims, type TokenClaims } from '../../apps-script/src/auth';
import type { Cell } from '../../apps-script/src/rows';
import { TABS, type TabName } from '../../apps-script/src/schema';
import type { Table, Tables } from '../../apps-script/src/store';
import type { GeocodeResult } from '../../web/src/domain/api-types';
import { DEFAULT_BREADS, DEFAULT_MEATS } from '../../web/src/domain/types';

/** Where logs and photos are kept: the D1 database in production, an in-memory map in tests. */
export interface LogStore {
  loadTabs(user: string): Promise<Partial<Record<TabName, Cell[][]>>>;
  saveTabs(user: string, tabs: Partial<Record<TabName, Cell[][]>>): Promise<void>;
  putPhoto(user: string, id: string, mime: string, bytes: Uint8Array): Promise<void>;
  getPhoto(id: string): Promise<{ mime: string; bytes: Uint8Array } | null>;
}

export interface Deps {
  store: LogStore;
  clientId: string;
  /** Verifies a Google ID token's signature and returns its claims (Google's tokeninfo endpoint). */
  fetchClaims: (idToken: string) => Promise<TokenClaims | null>;
  geocode: (query: string) => Promise<GeocodeResult | null>;
  now: () => number; // seconds
  newId: () => string;
}

/** Photo ids from the Worker start with this, so the app knows to load them from /api/photo/. */
export const PHOTO_PREFIX = 'cf-';
/** D1 keeps rows under 2 MB; the app sends photos already shrunk to 1600 px JPEGs (a few hundred KB). */
const MAX_PHOTO_BYTES = 1_800_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** A new log starts with the bread and meat choices the owner's Sheet started with. */
function startingLists(): Cell[][] {
  const n = Math.max(DEFAULT_BREADS.length, DEFAULT_MEATS.length);
  const rows: Cell[][] = [['bread', 'meat']];
  for (let i = 0; i < n; i++) rows.push([DEFAULT_BREADS[i] ?? '', DEFAULT_MEATS[i] ?? '']);
  return rows;
}

/** In-memory tabs that remember which ones were written. */
export function memoryTables(start: Partial<Record<TabName, Cell[][]>>) {
  const values: Partial<Record<TabName, Cell[][]>> = { Lists: startingLists(), ...start };
  const changed = new Set<TabName>();
  const table = (tab: TabName): Table => ({
    read: () => (values[tab] ?? []).map((r) => [...r]),
    write: (v) => { values[tab] = v.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c))); changed.add(tab); },
  });
  const tables = Object.fromEntries((Object.keys(TABS) as TabName[]).map((t) => [t, table(t)])) as Tables;
  if (!start.Lists) changed.add('Lists');
  return { tables, changed: () => Object.fromEntries([...changed].map((t) => [t, values[t]!])) as Partial<Record<TabName, Cell[][]>> };
}

async function signedIn(idToken: unknown, deps: Deps): Promise<{ email: string; claims: TokenClaims | null }> {
  const claims = typeof idToken === 'string' && idToken ? await deps.fetchClaims(idToken) : null;
  return { email: checkClaims(claims, { clientId: deps.clientId, ownerEmails: [], anyone: true }, deps.now()), claims };
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** POST /api: the same body as the Apps Script ({ idToken, action, data }), plus action "all" to read your own log. */
export async function handleApi(raw: string, deps: Deps): Promise<ApiResponse> {
  let body: { idToken?: string; action?: string; data?: Record<string, unknown> };
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Bad JSON' };
  }
  try {
    const { email, claims } = await signedIn(body.idToken, deps);
    switch (body.action) {
      case 'all': {
        const { tables } = memoryTables(await deps.store.loadTabs(email));
        return handleGet({ action: 'all' }, tables);
      }
      case 'uploadPhoto': {
        const { mime_type, base64 } = (body.data ?? {}) as { mime_type?: string; base64?: string };
        if (!/^image\/(jpeg|png|webp)$/.test(mime_type ?? '')) return { ok: false, error: 'Unsupported photo type', code: 'input' };
        const bytes = base64 ? base64ToBytes(base64) : new Uint8Array();
        if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: 'Photo missing or too large', code: 'input' };
        const id = `${PHOTO_PREFIX}${deps.newId()}`;
        await deps.store.putPhoto(email, id, mime_type!, bytes);
        return { ok: true, photo_id: id };
      }
      case 'geocode': {
        const q = String(body.data?.query ?? '').trim();
        if (!q) return { ok: false, error: 'Address is required', code: 'input' };
        const hit = await deps.geocode(q);
        return hit ? { ok: true, ...hit } : { ok: false, error: 'Address not found' };
      }
      default: {
        const { tables, changed } = memoryTables(await deps.store.loadTabs(email));
        const res = handlePost(raw, tables, {
          config: { clientId: deps.clientId, ownerEmails: [], anyone: true },
          now: deps.now,
          fetchClaims: () => claims,
          savePhoto: () => { throw new Error('unreachable'); },
          geocode: () => null,
          withLock: (fn) => fn(),
        });
        if (res.ok) {
          const tabs = changed();
          if (Object.keys(tabs).length) await deps.store.saveTabs(email, tabs);
        }
        return res;
      }
    }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message, code: 'auth' };
    throw e;
  }
}

/** Routes for the Worker; anything else is the web app's static files. */
export async function route(req: Request, deps: Deps): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/photo/') && req.method === 'GET') {
    const photo = await deps.store.getPhoto(decodeURIComponent(url.pathname.slice('/api/photo/'.length)));
    if (!photo) return new Response('Not found', { status: 404 });
    return new Response(photo.bytes, { headers: { 'content-type': photo.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
  }
  if (url.pathname === '/api' || url.pathname === '/api/') {
    if (req.method === 'GET') {
      // Storefront photos come from Google Places, which only the owner's Apps Script has set up.
      if (url.searchParams.get('action') === 'shopPhotos') return json({ ok: true, photos: [], enabled: false });
      if (url.searchParams.get('action') === 'ping') return json({ ok: true, version: 1 });
      return json({ ok: false, error: 'Sign in and POST action "all" to read your log' }, 400);
    }
    if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    try {
      return json(await handleApi(await req.text(), deps));
    } catch (e) {
      console.error(e);
      return json({ ok: false, error: String(e) });
    }
  }
  return null;
}
