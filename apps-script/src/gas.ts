/**
 * Thin Google Apps Script wrappers. Everything with logic lives in plain modules with tests;
 * this file only touches SpreadsheetApp, ContentService and friends.
 */
import { handleGet } from './api';
import { TABS, TEXT_COLUMNS, type TabName } from './schema';
import type { Cell } from './rows';
import { ensureHeaders, type Table, type Tables } from './store';
import { DEFAULT_BREADS, DEFAULT_MEATS, PREPS, SHAPES } from '../../web/src/domain/types';

function spreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheetTable(ss: GoogleAppsScript.Spreadsheet.Spreadsheet, name: TabName): Table {
  const sheet = ss.getSheetByName(name) ?? ss.insertSheet(name);
  return {
    read: () => {
      const r = sheet.getLastRow();
      const c = sheet.getLastColumn();
      return r && c ? (sheet.getRange(1, 1, r, c).getValues() as Cell[][]) : [];
    },
    write: (values: Cell[][]) => {
      if (!values.length) return;
      const width = Math.max(...values.map((r) => r.length));
      const padded = values.map((r) => [...r, ...Array(width - r.length).fill('')]);
      const extraRows = sheet.getLastRow() - padded.length;
      sheet.getRange(1, 1, padded.length, width).setValues(padded);
      if (extraRows > 0) sheet.getRange(padded.length + 1, 1, extraRows, width).clearContent();
    },
  };
}

export function tables(): Tables {
  const ss = spreadsheet();
  return {
    Shops: sheetTable(ss, 'Shops'),
    Sandwiches: sheetTable(ss, 'Sandwiches'),
    Visits: sheetTable(ss, 'Visits'),
    Lists: sheetTable(ss, 'Lists'),
  };
}

export function json(body: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

export function doGet(e: GoogleAppsScript.Events.DoGet) {
  try {
    return json(handleGet((e && e.parameter) || {}, tables()));
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** Run once from the editor: creates tabs, headers, text formats, dropdowns and default lists. */
export function setupSheet() {
  const ss = spreadsheet();
  const t = tables();
  for (const tab of Object.keys(TABS) as TabName[]) {
    const headers = ensureHeaders(t[tab], tab);
    const sheet = ss.getSheetByName(tab)!;
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    headers.forEach((h, i) => {
      const col = sheet.getRange(2, i + 1, sheet.getMaxRows() - 1, 1);
      if (TEXT_COLUMNS.includes(h)) col.setNumberFormat('@');
      const options: Record<string, readonly string[]> = {
        status: ['visited', 'wishlist'], chain: ['chain', 'local'], area_type: ['chicago', 'suburb'],
        score_status: ['draft', 'confirmed'], shape: SHAPES, prep: PREPS,
      };
      if (options[h]) {
        col.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([...options[h]], true).setAllowInvalid(true).build());
      }
    });
  }
  const lists = t.Lists.read();
  if (lists.length <= 1) {
    const n = Math.max(DEFAULT_BREADS.length, DEFAULT_MEATS.length);
    const rows: Cell[][] = [['bread', 'meat']];
    for (let i = 0; i < n; i++) rows.push([DEFAULT_BREADS[i] ?? '', DEFAULT_MEATS[i] ?? '']);
    t.Lists.write(rows);
  }
  const extra = ss.getSheetByName('Sheet1');
  if (extra && extra.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(extra);
}
