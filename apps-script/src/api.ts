import type { GeocodeResult, WriteRequest } from '../../web/src/domain/api-types';
import { AuthError, checkClaims, type AuthConfig, type TokenClaims } from './auth';
import { InputError, saveRanking, saveShop, saveVisit } from './writes';
import { readDataset, type Tables } from './store';

export const API_VERSION = 1;

export interface ApiResponse {
  ok: boolean;
  error?: string;
  [k: string]: unknown;
}

export function handleGet(params: Record<string, string>, tables: Tables): ApiResponse {
  const action = params.action ?? 'all';
  if (action === 'all') return { ok: true, version: API_VERSION, fetched_at: new Date().toISOString(), ...readDataset(tables) };
  if (action === 'ping') return { ok: true, version: API_VERSION };
  return { ok: false, error: `unknown action: ${action}` };
}


export interface PostDeps {
  config: AuthConfig;
  now: () => number; // seconds
  fetchClaims: (idToken: string) => TokenClaims | null;
  savePhoto: (mimeType: string, base64: string) => string;
  geocode: (query: string) => GeocodeResult | null;
  withLock: <T>(fn: () => T) => T;
}

const MAX_PHOTO_BASE64 = 12 * 1024 * 1024;

export function handlePost(raw: string, tables: Tables, deps: PostDeps): ApiResponse {
  let body: { idToken?: string } & WriteRequest;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Bad JSON' };
  }
  try {
    const email = checkClaims(body.idToken ? deps.fetchClaims(body.idToken) : null, deps.config, deps.now());
    switch (body.action) {
      case 'whoami':
        return { ok: true, email };
      case 'saveVisit':
        return { ok: true, ...deps.withLock(() => saveVisit(tables, body.data)) };
      case 'saveShop':
        return { ok: true, shop_id: deps.withLock(() => saveShop(tables, body.data)) };
      case 'saveRanking':
        return { ok: true, ranked: deps.withLock(() => saveRanking(tables, body.data?.order)) };
      case 'uploadPhoto': {
        const { mime_type, base64 } = body.data ?? ({} as { mime_type: string; base64: string });
        if (!/^image\/(jpeg|png|webp|heic)$/.test(mime_type ?? '')) throw new InputError('Unsupported photo type');
        if (!base64 || base64.length > MAX_PHOTO_BASE64) throw new InputError('Photo missing or too large');
        return { ok: true, photo_id: deps.savePhoto(mime_type, base64) };
      }
      case 'geocode': {
        const q = String(body.data?.query ?? '').trim();
        if (!q) throw new InputError('Address is required');
        const hit = deps.geocode(q);
        return hit ? { ok: true, ...hit } : { ok: false, error: 'Address not found' };
      }
      default:
        return { ok: false, error: `unknown action: ${(body as { action?: string }).action}` };
    }
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message, code: 'auth' };
    if (e instanceof InputError) return { ok: false, error: e.message, code: 'input' };
    throw e;
  }
}
