import type { Dataset, Visit } from './types';

/**
 * One-time repair for the original import. In the older part of the log doc each photo sits just above the
 * next entry's heading, and the importer gave it to the entry above instead. Each pair is
 * [visit that got the photo, visit it belongs to], in doc order, worked out from the doc itself.
 */
export const PHOTO_MOVES: [from: string, to: string][] = [
  ['nonnas-sandwich-and-sundries-roasted-turkey-sandwich-1', 'nonnas-sandwich-and-sundries-cold-cut-1'],
  ['lucias-famous-deli-turkey-club-1', 'l-and-m-fine-foods-1'],
  ['l-and-m-fine-foods-1', 'red-star-deli-1'],
  ['fontinos-fontanos-on-75th-1', 'bodega-bay-1'],
  ['bodega-bay-1', 'bodega-bay-turkey-panini-1'],
  ['goddess-and-the-baker-1', 'wyler-road-turkette-club-1'],
  ['wyler-road-turkette-club-1', 'cheba-hut-the-kind-1'],
  ['cheba-hut-the-kind-1', 'falcons-turkey-on-sour-panini-1'],
  ['falcons-turkey-on-sour-panini-1', 'rosies-sidekick-sandwich-shop-turkey-cold-1'],
  ['rosies-sidekick-sandwich-shop-turkey-cold-1', 'tempesta-market-13-the-franklin-1'],
  ['tempesta-market-13-the-franklin-1', 'bob-o-rinos-turkey-sandwich-1'],
  ['bob-o-rinos-turkey-sandwich-1', 'the-bourgeois-pig-a-tale-of-two-turkeys-1'],
  ['the-bourgeois-pig-a-tale-of-two-turkeys-1', 'the-bourgeois-pig-the-great-gatsby-panini-1'],
  ['the-bourgeois-pig-the-great-gatsby-panini-1', 'the-bourgeois-pig-turkey-panini-1'],
  ['the-bourgeois-pig-turkey-panini-1', 'la-boulangerie-turkey-bacon-1'],
  ['la-boulangerie-turkey-bacon-1', 'cafecito-the-pavo-1'],
  ['cafecito-the-pavo-1', 'publican-quality-meats-turkey-1'],
  ['publican-quality-meats-turkey-1', 'sottomorino-sandwich-and-cafe-1'],
  ['sottomorino-sandwich-and-cafe-1', 'sopraffina-4-cortina-1'],
  ['sopraffina-4-cortina-1', 'sopraffina-9-sorrento-1'],
  ['sopraffina-9-sorrento-1', 'sopraffina-10-tacchino-1'],
  ['sopraffina-10-tacchino-1', 'bertos-deli-downers-grove-1'],
  ['bertos-deli-downers-grove-1', 'brankos-sandwich-shop-italian-club-no-turkey-1'],
  ['brankos-sandwich-shop-italian-club-no-turkey-1', 'my-own-homemade-sweet-cheese-turkey-1'],
  ['my-own-homemade-sweet-cheese-turkey-1', 'milk-and-honey-grilled-chicken-sandwich-1'],
  ['milk-and-honey-grilled-chicken-sandwich-1', 'doms-fresh-market-primos-turkey-1'],
  ['doms-fresh-market-primos-turkey-1', 'angelos-foods-turkey-sandwich-downers-1'],
  ['angelos-foods-turkey-sandwich-downers-1', 'lappetito-turkey-pronto-1'],
  ['lappetito-turkey-pronto-1', 'gaslight-smoked-turkey-club-1'],
  ['gaslight-smoked-turkey-club-1', 'turkey-and-fig-melt-niff-jen-evettes-1'],
  ['turkey-and-fig-melt-niff-jen-evettes-1', 'the-maple-honey-shannons-lombard-1'],
  ['the-maple-honey-shannons-lombard-1', 'tarantino-prontos-hinsdale-1'],
  ['tarantino-prontos-hinsdale-1', 'my-own-homemade-turkey-caprese-1'],
  ['my-own-homemade-turkey-caprese-1', 'the-rye-deli-drink-house-smoked-turkey-1'],
];

export interface PhotoFixRow {
  visit: Visit;
  sandwichId: string;
  current: string; // photo_id now
  next: string; // photo_id after the fix ('' = no photo)
}

export interface PhotoFixPlan {
  rows: PhotoFixRow[];
  /** Why the fix isn't offered, when it isn't. */
  blocked: string;
}

/**
 * The visits whose photo changes, with the photo each should get, all read from the data as it is now
 * (moves chain, so they are computed together before anything is saved). Offered only while the data
 * still looks like the original import: every photo to move is still there, and the visits that had
 * no photo in the doc are still bare.
 */
export function planPhotoFix(data: Dataset): PhotoFixPlan {
  const byId = new Map(data.visits.map((v) => [v.visit_id, v]));
  const from = new Set(PHOTO_MOVES.map(([f]) => f));
  const to = new Set(PHOTO_MOVES.map(([, t]) => t));
  const missing = [...from, ...to].filter((id) => !byId.has(id));
  if (missing.length) return { rows: [], blocked: `Some sandwiches from the import are gone (${missing.length}).` };
  if ([...from].some((id) => !byId.get(id)!.photo_id)) return { rows: [], blocked: 'Already fixed, or photos were changed by hand.' };
  if ([...to].filter((id) => !from.has(id)).some((id) => byId.get(id)!.photo_id)) return { rows: [], blocked: 'Already fixed, or photos were changed by hand.' };

  const next = new Map<string, string>();
  for (const id of from) next.set(id, '');
  for (const [f, t] of PHOTO_MOVES) next.set(t, byId.get(f)!.photo_id);
  const rows = [...next.entries()]
    .map(([id, photo]) => ({ visit: byId.get(id)!, sandwichId: byId.get(id)!.sandwich_id, current: byId.get(id)!.photo_id, next: photo }))
    .filter((r) => r.current !== r.next);
  return { rows, blocked: '' };
}
