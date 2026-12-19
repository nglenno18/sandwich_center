import type { GeocodeResult, WriteRequest } from '../../web/src/domain/api-types';
import { AuthError, checkClaims, type AuthConfig, type TokenClaims } from './auth';
import { InputError, recordHistory, saveRanking, saveScores, saveShop, saveVisit } from './writes';
import { readDataset, upsert, type Tables } from './store';
import type { PlacePhoto, Shop } from '../../web/src/domain/types';
import { approvedChains, flagChain, readChains, reviewChain } from './chains';
import { placesByName, placesInBox, type PlacesDeps } from './places';

export const API_VERSION = 1;

export interface ApiResponse {
  ok: boolean;
  error?: string;
  [k: string]: unknown;
}

export interface GetDeps {
  /** Look a shop up on Google and copy its photos to Drive; null when no Places key is set up. */
  findPlacePhotos: ((q: { name: string; address: string; lat: number | null; lng: number | null }) => PlacePhoto[]) | null;
  withLock: <T>(fn: () => T) => T;
  /** Google Places search for new shops; null when no Places key is set up. */
  places?: PlacesDeps | null;
}

export function handleGet(params: Record<string, string>, tables: Tables, deps?: GetDeps): ApiResponse {
  const action = params.action ?? 'all';
  if (action === 'all') return { ok: true, version: API_VERSION, fetched_at: new Date().toISOString(), ...readDataset(tables) };
  if (action === 'ping') return { ok: true, version: API_VERSION, place_photos: !!deps?.findPlacePhotos, places: !!deps?.places };
  if (action === 'places' || action === 'placesByName') {
    if (!deps?.places) return { ok: true, places: [], enabled: false };
    const n = (k: string) => (params[k] ? Number(params[k]) : NaN);
    return action === 'places'
      ? placesInBox({ south: n('south'), west: n('west'), north: n('north'), east: n('east') }, deps.places)
      : placesByName(params.q ?? '', { lat: n('lat'), lng: n('lng') }, deps.places);
  }
  if (action === 'chains') return { ok: true, chains: approvedChains(tables) };
  if (action === 'shopPhotos') return shopPhotos(params.shop_id ?? '', tables, deps);
  return { ok: false, error: `unknown action: ${action}` };
}

/**
 * A shop's storefront photos. Each shop is looked up on Google once; the photos are kept in Drive and listed in
 * the Shops tab, so later visits (and anyone else) cost nothing.
 */
function shopPhotos(shopId: string, tables: Tables, deps?: GetDeps): ApiResponse {
  const find = (): Shop | undefined => readDataset(tables).shops.find((s) => s.shop_id === shopId);
  const shop = find();
  if (!shop) return { ok: false, error: 'Unknown shop' };
  if (shop.place_photos) return { ok: true, photos: shop.place_photos };
  if (!deps?.findPlacePhotos) return { ok: true, photos: [], enabled: false };
  return deps.withLock(() => {
    const again = find()!;
    if (again.place_photos) return { ok: true, photos: again.place_photos };
    const photos = deps.findPlacePhotos!({ name: again.name, address: again.address, lat: again.lat, lng: again.lng });
    upsert(tables.Shops, 'Shops', [{ shop_id: shopId, place_photos: JSON.stringify(photos) }]);
    return { ok: true, photos };
  });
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
    const claims = body.idToken ? deps.fetchClaims(body.idToken) : null;
    if (body.action === 'flagChain') {
      // Anyone signed in with Google may flag a chain; only the owner's flag counts right away.
      const who = checkClaims(claims, { ...deps.config, anyone: true }, deps.now());
      const owner = deps.config.ownerEmails.some((e) => e.toLowerCase() === who);
      return { ok: true, status: deps.withLock(() => flagChain(tables, body.data?.name, who, owner, chicagoDate(deps.now()))) };
    }
    const email = checkClaims(claims, deps.config, deps.now());
    switch (body.action) {
      case 'whoami':
        return { ok: true, email };
      case 'saveVisit':
        return { ok: true, ...deps.withLock(() => { const r = saveVisit(tables, body.data); recordHistory(tables, chicagoDate(deps.now())); return r; }) };
      case 'saveShop':
        return { ok: true, shop_id: deps.withLock(() => saveShop(tables, body.data)) };
      case 'saveRanking':
        return { ok: true, ranked: deps.withLock(() => saveRanking(tables, body.data?.order)) };
      case 'saveScores':
        return { ok: true, saved: deps.withLock(() => saveScores(tables, body.data, chicagoDate(deps.now()))) };
      case 'chains':
        return { ok: true, chains: readChains(tables) };
      case 'reviewChain':
        return { ok: true, status: deps.withLock(() => reviewChain(tables, body.data?.chain_id, body.data?.approve)) };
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

/** The date in Chicago (his time zone) for a time in seconds, as YYYY-MM-DD. */
export function chicagoDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
}
