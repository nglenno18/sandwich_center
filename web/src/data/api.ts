import type { Dataset, PlacePhoto } from '../domain/types';

export const API_URL: string = import.meta.env.VITE_API_URL ?? '';
const CACHE_KEY = 'sandwich-log:data:v1';

export interface Cached {
  data: Dataset;
  fetched_at: string;
}

export function readCache(storage: Storage = localStorage): Cached | null {
  try {
    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Cached;
    return parsed?.data?.sandwiches ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCache(c: Cached, storage: Storage = localStorage) {
  try {
    storage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    // Storage full or blocked: the app still works without a cache.
  }
}

export function parseDataset(body: unknown): Cached {
  const b = body as Partial<Dataset> & { ok?: boolean; error?: string; fetched_at?: string };
  if (!b || b.ok === false) throw new Error(b?.error ?? 'Empty response');
  if (!Array.isArray(b.shops) || !Array.isArray(b.sandwiches) || !Array.isArray(b.visits)) throw new Error('Malformed response');
  return {
    data: { shops: b.shops, sandwiches: b.sandwiches, visits: b.visits, lists: b.lists ?? { bread: [], meat: [] } },
    fetched_at: b.fetched_at ?? new Date().toISOString(),
  };
}

export async function fetchDataset(url = API_URL, fetchFn: typeof fetch = fetch): Promise<Cached> {
  if (!url) throw new Error('VITE_API_URL is not set');
  const res = await fetchFn(`${url}${url.includes('?') ? '&' : '?'}action=all`, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseDataset(await res.json());
}

/**
 * Stale-while-revalidate: calls onData with the cache right away (if any), then with fresh data.
 * onError only fires when the network fails; cached data stays on screen.
 */
export async function loadDataset(
  onData: (c: Cached, fromCache: boolean) => void,
  onError: (e: Error) => void,
  opts: { url?: string; fetchFn?: typeof fetch; storage?: Storage } = {},
) {
  const cached = readCache(opts.storage);
  if (cached) onData(cached, true);
  try {
    const fresh = await fetchDataset(opts.url, opts.fetchFn);
    writeCache(fresh, opts.storage);
    onData(fresh, false);
  } catch (e) {
    onError(e as Error);
  }
}

/** A shop's storefront photos (looked up on Google by the Apps Script the first time). Rejects if it can't get them. */
export async function fetchShopPhotos(shopId: string, url = API_URL, fetchFn: typeof fetch = fetch): Promise<PlacePhoto[]> {
  if (!url) throw new Error('VITE_API_URL is not set');
  const res = await fetchFn(`${url}${url.includes('?') ? '&' : '?'}action=shopPhotos&shop_id=${encodeURIComponent(shopId)}`, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const b = (await res.json()) as { ok?: boolean; error?: string; photos?: PlacePhoto[] };
  if (!b.ok || !Array.isArray(b.photos)) throw new Error(b.error ?? 'No photos');
  return b.photos;
}
