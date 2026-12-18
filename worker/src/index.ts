import type { TokenClaims } from '../../apps-script/src/auth';
import type { Cell } from '../../apps-script/src/rows';
import type { TabName } from '../../apps-script/src/schema';
import type { GeocodeResult } from '../../web/src/domain/api-types';
import { route, type LogStore } from './app';

export interface Env {
  /** Missing in branch previews. */
  DB?: D1Database;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS tabs (user TEXT NOT NULL, tab TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user, tab))',
  'CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, user TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL)',
];
let ready: Promise<unknown> | null = null;

/** Tables are made on first use, so a new database needs no setup step. */
export function d1Store(db: D1Database): LogStore {
  const init = () => (ready ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready = null; throw e; }));
  return {
    async loadTabs(user) {
      await init();
      const { results } = await db.prepare('SELECT tab, data FROM tabs WHERE user = ?').bind(user).all<{ tab: TabName; data: string }>();
      return Object.fromEntries(results.map((r) => [r.tab, JSON.parse(r.data) as Cell[][]]));
    },
    async saveTabs(user, tabs) {
      await init();
      const now = new Date().toISOString();
      await db.batch(Object.entries(tabs).map(([tab, values]) => db
        .prepare('INSERT INTO tabs (user, tab, data, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (user, tab) DO UPDATE SET data = ?3, updated_at = ?4')
        .bind(user, tab, JSON.stringify(values), now)));
    },
    async putPhoto(user, id, mime, bytes) {
      await init();
      await db.prepare('INSERT INTO photos (id, user, mime, data, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, user, mime, bytes, new Date().toISOString()).run();
    },
    async getPhoto(id) {
      await init();
      const row = await db.prepare('SELECT mime, data FROM photos WHERE id = ?').bind(id).first<{ mime: string; data: ArrayBuffer | number[] }>();
      return row ? { mime: row.mime, bytes: new Uint8Array(row.data) } : null;
    },
  };
}

/** Google checks the token's signature for us. */
async function fetchClaims(idToken: string): Promise<TokenClaims | null> {
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  return res.ok ? ((await res.json()) as TokenClaims) : null;
}

interface NominatimHit {
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string>;
}

/** Addresses for new shops, from OpenStreetMap (the app already uses it to find shops). */
async function geocode(query: string): Promise<GeocodeResult | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'user-agent': 'sandwich-center/1.0 (Cloudflare Worker)', 'accept-language': 'en' } });
  if (!res.ok) return null;
  const hit = ((await res.json()) as NominatimHit[])[0];
  if (!hit) return null;
  const a = hit.address ?? {};
  return {
    lat: Number(hit.lat),
    lng: Number(hit.lon),
    formatted_address: hit.display_name,
    neighborhood: a.neighbourhood ?? a.suburb ?? a.quarter ?? '',
    locality: a.city ?? a.town ?? a.village ?? '',
  };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (!env.DB && new URL(req.url).pathname.startsWith('/api')) {
      return Response.json({ ok: false, error: 'Personal logs are turned off in this preview' }, { status: 503 });
    }
    const res = await route(req, {
      store: d1Store(env.DB!),
      clientId: env.GOOGLE_CLIENT_ID,
      fetchClaims,
      geocode,
      now: () => Math.floor(Date.now() / 1000),
      newId: () => crypto.randomUUID(),
    });
    return res ?? env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
