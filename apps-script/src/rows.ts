import type { Lists, PlacePhoto, Sandwich, Shop, Visit } from '../../web/src/domain/types';

export type Cell = string | number | boolean | Date | null;
export type Row = Record<string, Cell>;

/** Turn a 2-D sheet range (header row first) into objects keyed by header. Blank rows are dropped. */
export function rowsToObjects(values: Cell[][]): Row[] {
  if (values.length === 0) return [];
  const headers = values[0].map((h) => String(h ?? '').trim());
  return values.slice(1)
    .filter((r) => r.some((c) => c !== '' && c != null))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function str(c: Cell | undefined): string {
  if (c == null) return '';
  if (c instanceof Date) return `${c.getFullYear()}-${pad(c.getMonth() + 1)}-${pad(c.getDate())}`;
  return String(c).trim();
}

export function num(c: Cell | undefined): number | null {
  if (c == null || c === '' || typeof c === 'boolean' || c instanceof Date) return null;
  const n = typeof c === 'number' ? c : Number(String(c).replace(/[$,]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function bool(c: Cell | undefined, fallback = false): boolean {
  if (typeof c === 'boolean') return c;
  const s = str(c).toLowerCase();
  if (['true', 'yes', 'y', '1', 'x'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  return fallback;
}

function oneOf<T extends string>(c: Cell | undefined, allowed: readonly T[], fallback: T): T {
  const s = str(c);
  return (allowed as readonly string[]).includes(s) ? (s as T) : fallback;
}

export function placePhotos(c: Cell | undefined): PlacePhoto[] | undefined {
  const s = str(c);
  if (!s) return undefined;
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((p) => p && typeof p.id === 'string').map((p) => ({ id: p.id, by: String(p.by ?? ''), by_uri: String(p.by_uri ?? '') })) : undefined;
  } catch {
    return undefined;
  }
}

export function toShop(r: Row): Shop {
  return {
    shop_id: str(r.shop_id),
    name: str(r.name),
    status: oneOf(r.status, ['visited', 'wishlist'] as const, 'visited'),
    address: str(r.address),
    lat: num(r.lat),
    lng: num(r.lng),
    geography: str(r.geography),
    area_type: oneOf(r.area_type, ['chicago', 'suburb', ''] as const, ''),
    chain: oneOf(r.chain, ['chain', 'local'] as const, 'local'),
    chain_override: bool(r.chain_override),
    location_confirmed: bool(r.location_confirmed, true),
    wishlist_note: str(r.wishlist_note),
    place_photos: placePhotos(r.place_photos),
  };
}

export function toSandwich(r: Row): Sandwich {
  return {
    sandwich_id: str(r.sandwich_id),
    shop_id: str(r.shop_id),
    name: str(r.name),
    homemade: bool(r.homemade),
    custom: bool(r.custom),
    description: str(r.description),
    shape: str(r.shape) as Sandwich['shape'],
    prep: str(r.prep) as Sandwich['prep'],
    bread: str(r.bread),
    meat: str(r.meat),
    compare_to: str(r.compare_to).split(',').map((s) => s.trim()).filter(Boolean),
    compare_text: str(r.compare_text),
    rank: num(r.rank),
  };
}

export function toVisit(r: Row): Visit {
  const date = str(r.date) || null;
  return {
    visit_id: str(r.visit_id),
    sandwich_id: str(r.sandwich_id),
    date,
    date_quality: date ? 'exact' : 'unknown',
    overall: num(r.overall),
    bread_score: num(r.bread_score),
    fillings_score: num(r.fillings_score),
    value_score: num(r.value_score),
    score_status: oneOf(r.score_status, ['draft', 'confirmed'] as const, 'confirmed'),
    mods: str(r.mods),
    notes: str(r.notes),
    price: num(r.price),
    photo_id: str(r.photo_id),
    source_order: num(r.source_order),
  };
}

export function toLists(values: Cell[][]): Lists {
  const rows = rowsToObjects(values);
  const col = (k: string) => rows.map((r) => str(r[k])).filter(Boolean);
  return { bread: col('bread'), meat: col('meat') };
}

/** Object → row in header order, for writing back. Arrays are joined with commas. */
export function objectToRow(headers: string[], obj: Record<string, unknown>): Cell[] {
  return headers.map((h) => {
    const v = obj[h];
    if (v == null) return '';
    if (Array.isArray(v)) return v.join(',');
    return v as Cell;
  });
}
