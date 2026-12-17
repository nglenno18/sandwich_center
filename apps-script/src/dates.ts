import { str } from './rows';
import { ensureHeaders, type Tables } from './store';

export interface DatesFile {
  version: number;
  dates: { visit_id: string; date: string }[];
}

export interface ApplyDatesResult {
  applied: string[];
  /** Visits that already had a date in the Sheet (kept as they are). */
  kept: { visit_id: string; sheet: string; photo: string }[];
  /** Visit IDs that are no longer in the Sheet. */
  missing: string[];
}

/**
 * Write photo dates into visits that have no date yet. A date already in the Sheet (typed by Nolan
 * or from an earlier run) always wins, and no other column or row is touched.
 */
export function applyDates(file: DatesFile, t: Tables): ApplyDatesResult {
  if (file.version !== 1) throw new Error(`Unsupported dates file version ${file.version}`);
  const headers = ensureHeaders(t.Visits, 'Visits');
  const values = t.Visits.read();
  const idCol = headers.indexOf('visit_id');
  const dateCol = headers.indexOf('date');
  const qualityCol = headers.indexOf('date_quality');
  const rowOf = new Map<string, number>();
  values.slice(1).forEach((r, i) => rowOf.set(str(r[idCol]), i + 1));

  const result: ApplyDatesResult = { applied: [], kept: [], missing: [] };
  for (const { visit_id, date } of file.dates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date "${date}" for ${visit_id}`);
    const at = rowOf.get(visit_id);
    if (at == null) {
      result.missing.push(visit_id);
      continue;
    }
    const row = values[at];
    const current = str(row[dateCol]);
    if (current) {
      result.kept.push({ visit_id, sheet: current, photo: date });
      continue;
    }
    row[dateCol] = date;
    row[qualityCol] = 'exact';
    result.applied.push(visit_id);
  }
  if (result.applied.length) t.Visits.write(values);
  return result;
}
