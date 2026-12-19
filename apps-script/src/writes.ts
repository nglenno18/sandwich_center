import type { SaveVisitInput, SaveVisitResult, ShopInput } from '../../web/src/domain/api-types';
import { PREPS, SHAPES, type Visit } from '../../web/src/domain/types';
import { validateVisit } from '../../web/src/domain/validate';
import { rowsToObjects, str, toVisit } from './rows';
import { addListValues, readDataset, upsert, type Tables } from './store';
import { buildViews, sortViews } from '../../web/src/domain/logic';

export class InputError extends Error {
  readonly code = 'input';
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}

export function uniqueId(base: string, taken: Set<string>): string {
  let id = slug(base);
  for (let n = 2; taken.has(id); n++) id = `${slug(base)}-${n}`;
  return id;
}

const ids = (t: Tables, tab: 'Shops' | 'Sandwiches' | 'Visits', col: string) =>
  rowsToObjects(t[tab].read()).map((r) => str(r[col])).filter(Boolean);

const SHOP_FIELDS = ['name', 'status', 'address', 'lat', 'lng', 'geography', 'area_type', 'chain', 'chain_override',
  'location_confirmed', 'wishlist_note'] as const;
const SANDWICH_FIELDS = ['shop_id', 'name', 'homemade', 'description', 'shape', 'prep', 'bread', 'meat', 'compare_to', 'compare_text', 'custom'] as const;
const VISIT_FIELDS = ['date', 'overall', 'bread_score', 'fillings_score', 'value_score', 'score_status', 'mods', 'notes', 'price', 'photo_id'] as const;

/** Copy only known fields that were sent, so a partial edit never blanks other columns. */
function pick(src: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) if (f in src && src[f] !== undefined) out[f] = src[f] ?? '';
  return out;
}

/** Create or update a shop (R28 new shop, R31 wishlist shop, R7 location confirm). */
export function saveShop(t: Tables, input: ShopInput, defaults: { status: 'visited' | 'wishlist' } = { status: 'wishlist' }): string {
  const existing = new Set(ids(t, 'Shops', 'shop_id'));
  let shopId = input.shop_id ?? '';
  const fields = pick(input as Record<string, unknown>, SHOP_FIELDS);
  if (shopId) {
    if (!existing.has(shopId)) throw new InputError(`Unknown shop ${shopId}`);
  } else {
    const name = String(input.name ?? '').trim();
    if (!name) throw new InputError('Shop name is required');
    shopId = uniqueId(`${name}${input.geography ? ` ${input.geography}` : ''}`, existing);
    Object.assign(fields, {
      name, status: input.status ?? defaults.status, chain: input.chain ?? 'local', chain_override: input.chain != null,
      location_confirmed: input.location_confirmed ?? true,
    });
  }
  if ('chain' in fields && input.shop_id) fields.chain_override = true;
  upsert(t.Shops, 'Shops', [{ shop_id: shopId, ...fields }]);
  return shopId;
}

/**
 * Save his own order for the score list: `order` lists sandwich ids top first. Every other sandwich loses its
 * rank, so an empty list puts everything back in score order.
 */
function checkOrder(t: Tables, order: unknown): string[] {
  if (!Array.isArray(order) || order.some((id) => typeof id !== 'string')) throw new InputError('order must be a list of sandwich ids');
  const known = ids(t, 'Sandwiches', 'sandwich_id');
  const knownSet = new Set(known);
  const unknown = order.find((id) => !knownSet.has(id));
  if (unknown) throw new InputError(`Unknown sandwich ${unknown}`);
  if (new Set(order).size !== order.length) throw new InputError('A sandwich is listed twice');
  return known;
}

export function saveRanking(t: Tables, order: unknown): number {
  const known = checkOrder(t, order);
  const rank = new Map((order as string[]).map((id, i) => [id, i + 1]));
  upsert(t.Sandwiches, 'Sandwiches', known.map((id) => ({ sandwich_id: id, rank: rank.get(id) ?? '' })));
  return rank.size;
}

/**
 * Set scores from dragging in the score list: each entry gives a visit its new overall score, and `order` (sandwich
 * ids, top first) sets each sandwich's rank, his order within a score. The first time a visit's score changes this
 * way, its score before is kept in the hidden original_overall column ("none" if it had none).
 */
export function saveScores(t: Tables, input: unknown, today?: string): number {
  const scores = (input as { scores?: unknown } | null)?.scores;
  if (!Array.isArray(scores)) throw new InputError('scores must be a list');
  const order = (input as { order?: unknown }).order;
  if (order !== undefined) checkOrder(t, order);
  const rows = new Map(rowsToObjects(t.Visits.read()).map((r) => [str(r.visit_id), r]));
  const seen = new Set<string>();
  const updates = scores.map((e) => {
    const { visit_id, overall } = (e ?? {}) as { visit_id?: unknown; overall?: unknown };
    if (typeof visit_id !== 'string' || !rows.has(visit_id)) throw new InputError(`Unknown visit ${String(visit_id)}`);
    if (seen.has(visit_id)) throw new InputError('A visit is listed twice');
    seen.add(visit_id);
    if (typeof overall !== 'number' || !Number.isFinite(overall) || overall < 1 || overall > 10) throw new InputError('Scores must be 1–10');
    const row = rows.get(visit_id)!;
    const rec: Record<string, unknown> = { visit_id, overall: Math.round(overall * 100) / 100 };
    if (str(row.original_overall) === '') rec.original_overall = str(row.overall) === '' ? 'none' : row.overall;
    return rec;
  });
  if (updates.length) upsert(t.Visits, 'Visits', updates);
  if (order !== undefined) saveRanking(t, order);
  if (today) recordHistory(t, today);
  return updates.length;
}

/** Log or edit a visit, creating the shop and sandwich if needed (R26, R28). */
export function saveVisit(t: Tables, input: SaveVisitInput): SaveVisitResult {
  const s = input.sandwich ?? {};
  const v = input.visit ?? {};
  if (s.shape && !(SHAPES as readonly string[]).includes(s.shape)) throw new InputError(`Unknown shape ${s.shape}`);
  if (s.prep && !(PREPS as readonly string[]).includes(s.prep)) throw new InputError(`Unknown prep ${s.prep}`);

  // An existing sandwich keeps its shop and homemade flag unless the input says otherwise.
  const known = s.sandwich_id ? rowsToObjects(t.Sandwiches.read()).find((r) => str(r.sandwich_id) === s.sandwich_id) : undefined;
  const homemade = s.homemade ?? (known ? str(known.homemade).toLowerCase() === 'true' || known.homemade === true : false);
  let shopId = homemade ? '' : input.shop_id ?? (known ? str(known.shop_id) : '');
  if (!homemade && !shopId && input.new_shop) shopId = saveShop(t, input.new_shop, { status: 'visited' });
  const shopRows = rowsToObjects(t.Shops.read());
  const shop = shopRows.find((r) => str(r.shop_id) === shopId);
  if (!homemade && !shop) throw new InputError('Pick a shop or add a new one');

  // Sandwich.
  const sandwichIds = new Set(ids(t, 'Sandwiches', 'sandwich_id'));
  let sandwichId = s.sandwich_id ?? '';
  const sFields = pick(s as Record<string, unknown>, SANDWICH_FIELDS);
  if (Array.isArray(s.compare_to)) sFields.compare_to = s.compare_to.join(',');
  if (sandwichId) {
    if (!sandwichIds.has(sandwichId)) throw new InputError(`Unknown sandwich ${sandwichId}`);
  } else {
    const name = String(s.name ?? '').trim();
    if (!name) throw new InputError('Sandwich name is required');
    sandwichId = uniqueId(`${homemade ? 'homemade' : str(shop!.name)} ${name}`, sandwichIds);
    Object.assign(sFields, { name, homemade, shop_id: shopId });
  }
  upsert(t.Sandwiches, 'Sandwiches', [{ sandwich_id: sandwichId, ...sFields }]);

  // Visit.
  const visitRows = rowsToObjects(t.Visits.read());
  let visitId = v.visit_id ?? '';
  const vFields = pick(v as Record<string, unknown>, VISIT_FIELDS);
  if (visitId) {
    const row = visitRows.find((r) => str(r.visit_id) === visitId);
    if (!row) throw new InputError(`Unknown visit ${visitId}`);
    if (str(row.sandwich_id) !== sandwichId) throw new InputError('Visit belongs to another sandwich');
  } else {
    const taken = new Set(visitRows.map((r) => str(r.visit_id)));
    let n = visitRows.filter((r) => str(r.sandwich_id) === sandwichId).length + 1;
    while (taken.has(`${sandwichId}-${n}`)) n++;
    visitId = `${sandwichId}-${n}`;
    if (!vFields.date) throw new InputError('Date is required for new visits');
    vFields.score_status = vFields.score_status || 'confirmed';
  }
  const merged: Visit = toVisit({ ...visitRowFor(visitRows, visitId), ...(vFields as Record<string, never>), visit_id: visitId, sandwich_id: sandwichId });
  const problems = validateVisit(merged);
  if (problems.length) throw new InputError(problems.join('; '));
  if ('date' in vFields) vFields.date_quality = vFields.date ? 'exact' : 'unknown';
  upsert(t.Visits, 'Visits', [{ visit_id: visitId, sandwich_id: sandwichId, ...vFields }]);

  // Logging at a wishlist shop marks it visited (R26).
  if (shop && str(shop.status) === 'wishlist') upsert(t.Shops, 'Shops', [{ shop_id: shopId, status: 'visited' }]);

  // New dropdown values (R12).
  if (s.bread) addListValues(t.Lists, 'bread', [s.bread]);
  if (s.meat) addListValues(t.Lists, 'meat', [s.meat]);

  return { shop_id: shopId, sandwich_id: sandwichId, visit_id: visitId };
}

function visitRowFor(rows: ReturnType<typeof rowsToObjects>, id: string) {
  return rows.find((r) => str(r.visit_id) === id) ?? {};
}

/**
 * Log today's score and place in the score list for every sandwich whose score or place changed since its last
 * entry. One row per sandwich per day (`entry_id` = date:sandwich): later changes the same day overwrite it, so
 * each row is how that day ended. The first run logs everyone, as the starting point.
 */
export function recordHistory(t: Tables, today: string): number {
  // Each sandwich's latest entry (dates are YYYY-MM-DD, so they sort as text).
  const last = new Map<string, { date: string; score: string; place: string }>();
  for (const r of rowsToObjects(t.History.read())) {
    const e = { date: str(r.date), score: str(r.score), place: str(r.place) };
    const prev = last.get(str(r.sandwich_id));
    if (!prev || e.date >= prev.date) last.set(str(r.sandwich_id), e);
  }
  const scored = sortViews(buildViews(readDataset(t)), 'score').filter((v) => v.score != null);
  const rows = scored.map((v, i) => ({ id: v.sandwich.sandwich_id, score: String(v.score), place: String(i + 1) }))
    .filter((r) => { const p = last.get(r.id); return !p || p.score !== r.score || p.place !== r.place; })
    .map((r) => ({ entry_id: `${today}:${r.id}`, date: today, sandwich_id: r.id, score: Number(r.score), place: Number(r.place) }));
  if (rows.length) upsert(t.History, 'History', rows);
  return rows.length;
}
