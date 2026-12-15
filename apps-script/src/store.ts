import type { Dataset } from '../../web/src/domain/types';
import { ID_COLUMN, TABS, type TabName } from './schema';
import { type Cell, objectToRow, rowsToObjects, str, toLists, toSandwich, toShop, toVisit } from './rows';

/** Minimal view of one sheet tab, so the logic can run against a fake in tests. */
export interface Table {
  read(): Cell[][];
  write(values: Cell[][]): void;
}

export type Tables = Record<TabName, Table>;

/** Ensure the header row has every schema column (keeps any extra columns Nolan added). */
export function ensureHeaders(table: Table, tab: TabName): string[] {
  const values = table.read();
  const existing = (values[0] ?? []).map((h) => str(h)).filter(Boolean);
  const headers = [...existing, ...TABS[tab].filter((h) => !existing.includes(h))];
  if (headers.length !== existing.length) {
    const width = headers.length;
    const body = values.slice(1).map((r) => [...r, ...Array(width - r.length).fill('')].slice(0, width));
    table.write([headers, ...body]);
  }
  return headers;
}

export function readDataset(t: Tables): Dataset {
  return {
    shops: rowsToObjects(t.Shops.read()).map(toShop).filter((s) => s.shop_id),
    sandwiches: rowsToObjects(t.Sandwiches.read()).map(toSandwich).filter((s) => s.sandwich_id),
    visits: rowsToObjects(t.Visits.read()).map(toVisit).filter((v) => v.visit_id),
    lists: toLists(t.Lists.read()),
  };
}

/**
 * Insert or update records by ID. Existing rows keep their position; columns not present
 * in a record are left untouched. In 'fill' mode existing non-blank cells are never changed.
 */
export function upsert(
  table: Table,
  tab: Exclude<TabName, 'Lists'>,
  records: Record<string, unknown>[],
  opts: { mode?: 'overwrite' | 'fill' } = {},
) {
  const fill = opts.mode === 'fill';
  const headers = ensureHeaders(table, tab);
  const values = table.read();
  const idCol = headers.indexOf(ID_COLUMN[tab]);
  const index = new Map<string, number>();
  values.slice(1).forEach((r, i) => {
    const id = str(r[idCol]);
    if (id) index.set(id, i + 1);
  });
  let inserted = 0;
  let updated = 0;
  for (const rec of records) {
    const id = str(rec[ID_COLUMN[tab]] as Cell);
    if (!id) throw new Error(`${tab}: record without ${ID_COLUMN[tab]}`);
    const fresh = objectToRow(headers, rec);
    const at = index.get(id);
    if (at != null) {
      values[at] = headers.map((h, i) => {
        const old = values[at][i] ?? '';
        if (!(h in rec)) return old;
        // Fill mode (re-imports): only write into blank cells, so edits made in the Sheet win.
        return fill && old !== '' && old != null ? old : fresh[i];
      });
      updated++;
    } else {
      values.push(fresh);
      index.set(id, values.length - 1);
      inserted++;
    }
  }
  table.write(values);
  return { inserted, updated };
}

/** Add values to a Lists column if missing (R12 "new values can be added"). */
export function addListValues(table: Table, column: 'bread' | 'meat', newValues: string[]): string[] {
  const headers = ensureHeaders(table, 'Lists');
  const values = table.read();
  const col = headers.indexOf(column);
  const current = values.slice(1).map((r) => str(r[col])).filter(Boolean);
  const toAdd = newValues.map((v) => v.trim()).filter((v) => v && !current.some((c) => c.toLowerCase() === v.toLowerCase()));
  if (!toAdd.length) return [];
  let row = current.length + 1;
  for (const v of toAdd) {
    while (values.length <= row) values.push(headers.map(() => ''));
    values[row][col] = v;
    row++;
  }
  table.write(values);
  return toAdd;
}
