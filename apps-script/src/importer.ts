import { addListValues, upsert, type Tables } from './store';
import { rowsToObjects, num, str } from './rows';

export interface Bundle {
  version: number;
  shops: Record<string, unknown>[];
  sandwiches: Record<string, unknown>[];
  visits: Record<string, unknown>[];
  photos: { file: string; visit_id: string }[];
  geocode: Record<string, string>;
  lists: { bread: string[]; meat: string[] };
}

export interface ImportDeps {
  /** Ensure a photo from the import folder is in the photos folder (shared by link); returns its Drive file ID. */
  storePhoto(file: string): string;
  geocode(query: string): { lat: number; lng: number } | null;
  log?(msg: string): void;
}

export interface ImportResult {
  shops: { inserted: number; updated: number };
  sandwiches: { inserted: number; updated: number };
  visits: { inserted: number; updated: number };
  photos: number;
  geocoded: string[];
  geocodeFailed: string[];
  listsAdded: string[];
}

/**
 * Load an import bundle into the Sheet (R2, R3, R36). Safe to re-run: rows are matched by ID and
 * only blank cells are filled, so anything edited in the Sheet or the app is kept.
 */
export function runImport(bundle: Bundle, t: Tables, deps: ImportDeps): ImportResult {
  if (bundle.version !== 1) throw new Error(`Unsupported bundle version ${bundle.version}`);
  const log = deps.log ?? (() => {});

  // Photos first, so visit rows get their Drive IDs.
  const photoByVisit = new Map<string, string>();
  for (const p of bundle.photos) {
    photoByVisit.set(p.visit_id, deps.storePhoto(p.file));
  }
  log(`photos: ${photoByVisit.size}`);

  // Geocode shops that have no coordinates yet in the Sheet.
  const existing = new Map(rowsToObjects(t.Shops.read()).map((r) => [str(r.shop_id), r]));
  const geocoded: string[] = [];
  const geocodeFailed: string[] = [];
  const shops = bundle.shops.map((s) => {
    const id = String(s.shop_id);
    const row = existing.get(id);
    if (row && num(row.lat) != null && num(row.lng) != null) return s;
    const q = bundle.geocode[id];
    const hit = q ? deps.geocode(q) : null;
    if (hit) {
      geocoded.push(id);
      return { ...s, lat: hit.lat, lng: hit.lng };
    }
    geocodeFailed.push(id);
    return s;
  });

  const visits = bundle.visits.map((v) => {
    const photo = photoByVisit.get(String(v.visit_id));
    return photo ? { ...v, photo_id: photo } : v;
  });

  const result: ImportResult = {
    shops: upsert(t.Shops, 'Shops', shops, { mode: 'fill' }),
    sandwiches: upsert(t.Sandwiches, 'Sandwiches', bundle.sandwiches, { mode: 'fill' }),
    visits: upsert(t.Visits, 'Visits', visits, { mode: 'fill' }),
    photos: photoByVisit.size,
    geocoded,
    geocodeFailed,
    listsAdded: [
      ...addListValues(t.Lists, 'bread', bundle.lists.bread ?? []),
      ...addListValues(t.Lists, 'meat', bundle.lists.meat ?? []),
    ],
  };
  log(JSON.stringify(result));
  return result;
}
