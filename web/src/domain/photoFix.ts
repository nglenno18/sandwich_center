import type { Dataset, Visit } from './types';

/**
 * One-time repair for the original import. In the older part of the log doc each photo sits just above the
 * next entry's heading, and the importer gave it to the entry above instead.
 *
 * The first fix moved photos along that chain one save at a time and stopped after 19 of 38 saves, which left
 * the rest unmoved and dropped the four photos that were mid-move. This version names every visit's final photo
 * outright, so the saves can run in any order and pick up again after an interruption:
 * - `want` is the Drive file that is already the right photo (read from the live data and checked by eye
 *   against the doc), or
 * - `asset` is the doc's photo shipped with the app, uploaded again because its Drive file is no longer
 *   linked from any visit.
 * `was` is the photo the visit has now; a visit whose photo is anything else was changed by hand and is left alone.
 */
export interface PhotoRepair {
  visit: string;
  was: string;
  want?: string;
  asset?: string;
}

const asset = (visit: string) => `/photo-fix/${visit}.jpg`;

export const PHOTO_REPAIRS: PhotoRepair[] = [
  { visit: 'nonnas-sandwich-and-sundries-cold-cut-1', was: '', asset: asset('nonnas-sandwich-and-sundries-cold-cut-1') },
  { visit: 'red-star-deli-1', was: '', asset: asset('red-star-deli-1') },
  { visit: 'bodega-bay-turkey-panini-1', was: '', asset: asset('bodega-bay-turkey-panini-1') },
  { visit: 'sopraffina-4-cortina-1', was: '1hOUSv3286R1P7mEZvX9ApLtS1Do56Odj', asset: asset('sopraffina-4-cortina-1') },
  { visit: 'sopraffina-9-sorrento-1', was: '1Mzn0pklTu7VMaVryOgFML9h6CasguP45', want: '1hOUSv3286R1P7mEZvX9ApLtS1Do56Odj' },
  { visit: 'sopraffina-10-tacchino-1', was: '1__10W8gMTOHPV7RU5ZnSPQnYFfDj_OYM', want: '1Mzn0pklTu7VMaVryOgFML9h6CasguP45' },
  { visit: 'bertos-deli-downers-grove-1', was: '1m_q_lrObhsOt5Ksu_AH43zxghLBaWR-B', want: '1__10W8gMTOHPV7RU5ZnSPQnYFfDj_OYM' },
  { visit: 'brankos-sandwich-shop-italian-club-no-turkey-1', was: '1arH-Yq8bS_7ywN9El-6y9sBCkBQ9YMqL', want: '1m_q_lrObhsOt5Ksu_AH43zxghLBaWR-B' },
  { visit: 'my-own-homemade-sweet-cheese-turkey-1', was: '1X2pfRIc--qwJFMlvHM78lf4JtnZajpvJ', want: '1arH-Yq8bS_7ywN9El-6y9sBCkBQ9YMqL' },
  { visit: 'milk-and-honey-grilled-chicken-sandwich-1', was: '1XY4zPAeanLCgT70KNKXQPmz1WkdXStzW', want: '1X2pfRIc--qwJFMlvHM78lf4JtnZajpvJ' },
  { visit: 'doms-fresh-market-primos-turkey-1', was: '1SwBzdCzoZs3e8JEfb2rnuRIpLowjVR7E', want: '1XY4zPAeanLCgT70KNKXQPmz1WkdXStzW' },
  { visit: 'angelos-foods-turkey-sandwich-downers-1', was: '1FX19CNcPjkipU38wEs0sgGvvRj2vwoy3', want: '1SwBzdCzoZs3e8JEfb2rnuRIpLowjVR7E' },
  { visit: 'lappetito-turkey-pronto-1', was: '1WcCfwv3RevPQFhPaRxNC-jZXItEtyGFF', want: '1FX19CNcPjkipU38wEs0sgGvvRj2vwoy3' },
  { visit: 'gaslight-smoked-turkey-club-1', was: '1iUWmsuBiIsfg3pluywE7o9-ab16oT_Fp', want: '1WcCfwv3RevPQFhPaRxNC-jZXItEtyGFF' },
  { visit: 'turkey-and-fig-melt-niff-jen-evettes-1', was: '1_TDqzquZLDBqgzOT7msD0Mmay-gMlPNd', want: '1iUWmsuBiIsfg3pluywE7o9-ab16oT_Fp' },
  { visit: 'the-maple-honey-shannons-lombard-1', was: '1YqiX_CpV8sSFajMJeSn9K1UlMY8PX6yE', want: '1_TDqzquZLDBqgzOT7msD0Mmay-gMlPNd' },
  { visit: 'tarantino-prontos-hinsdale-1', was: '183Shz1Pwl6DwQ3lp0GPGChRex8kguTC2', want: '1YqiX_CpV8sSFajMJeSn9K1UlMY8PX6yE' },
  { visit: 'my-own-homemade-turkey-caprese-1', was: '1kjcZLR-fGPsVdx7b9lAj8NEALUFdNuf3', want: '183Shz1Pwl6DwQ3lp0GPGChRex8kguTC2' },
  { visit: 'the-rye-deli-drink-house-smoked-turkey-1', was: '', want: '1kjcZLR-fGPsVdx7b9lAj8NEALUFdNuf3' },
];

export interface PhotoFixRow {
  visit: Visit;
  sandwichId: string;
  current: string; // photo_id now
  next: string; // Drive photo_id to save, or '' when `asset` must be uploaded first
  asset?: string;
}

/**
 * The visits that still need their photo set. A visit drops out once it has its photo (or, for an uploaded one,
 * any photo other than the one it had), or if it's gone or its photo was changed by hand, so the card shows only
 * what's left and disappears when everything is done.
 */
export function planPhotoFix(data: Dataset, repairs: PhotoRepair[] = PHOTO_REPAIRS): PhotoFixRow[] {
  const byId = new Map(data.visits.map((v) => [v.visit_id, v]));
  return repairs.flatMap((r) => {
    const v = byId.get(r.visit);
    if (!v || v.photo_id !== r.was) return [];
    return [{ visit: v, sandwichId: v.sandwich_id, current: v.photo_id, next: r.want ?? '', asset: r.asset }];
  });
}
