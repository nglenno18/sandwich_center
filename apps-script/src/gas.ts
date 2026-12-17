/**
 * Thin Google Apps Script wrappers. Everything with logic lives in plain modules with tests;
 * this file only touches SpreadsheetApp, ContentService and friends.
 */
import { handleGet, handlePost } from './api';
import type { GeocodeResult } from '../../web/src/domain/api-types';
import type { TokenClaims } from './auth';
import { applyDates } from './dates';
import { runImport } from './importer';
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

const IMPORT_FOLDER = 'sandwich-import';
const PHOTOS_FOLDER = 'Sandwich Log Photos';

function onlyFolder(name: string, parent?: GoogleAppsScript.Drive.Folder): GoogleAppsScript.Drive.Folder | null {
  const it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : null;
}

/** The Drive folder that holds every sandwich photo, created on first use. Its ID is kept in Script Properties. */
export function photosFolder(): GoogleAppsScript.Drive.Folder {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTOS_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = onlyFolder(PHOTOS_FOLDER) ?? DriveApp.createFolder(PHOTOS_FOLDER);
  props.setProperty('PHOTOS_FOLDER_ID', folder.getId());
  return folder;
}

export function shareByLink(file: GoogleAppsScript.Drive.File) {
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
}

export function geocodeQuery(query: string): { lat: number; lng: number } | null {
  const res = Maps.newGeocoder().setRegion('us').geocode(query) as { status: string; results: { geometry: { location: { lat: number; lng: number } } }[] };
  if (res.status !== 'OK' || !res.results.length) return null;
  const { lat, lng } = res.results[0].geometry.location;
  return { lat, lng };
}

/**
 * Run from the editor after uploading the `sandwich-import` folder (bundle.json + photos/) to Drive.
 * Safe to run again: nothing is duplicated and edits made in the Sheet are kept.
 */
export function importFromDrive() {
  const root = onlyFolder(IMPORT_FOLDER);
  if (!root) throw new Error(`Upload the "${IMPORT_FOLDER}" folder to the top of your Drive first.`);
  const bundleFile = root.getFilesByName('bundle.json');
  if (!bundleFile.hasNext()) throw new Error('bundle.json not found in the import folder');
  const bundle = JSON.parse(bundleFile.next().getBlob().getDataAsString('UTF-8'));
  const source = onlyFolder('photos', root);
  const target = photosFolder();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const result = runImport(bundle, tables(), {
      storePhoto: (name) => {
        const existing = target.getFilesByName(name);
        if (existing.hasNext()) return existing.next().getId();
        const src = source?.getFilesByName(name);
        if (!src || !src.hasNext()) throw new Error(`Photo ${name} missing from ${IMPORT_FOLDER}/photos`);
        const copy = src.next().makeCopy(name, target);
        shareByLink(copy);
        return copy.getId();
      },
      geocode: geocodeQuery,
      log: (m) => console.log(m),
    });
    console.log(`Import finished: ${JSON.stringify(result, null, 1)}`);
    return result;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Run from the editor after uploading dates.json (from `python -m sandwich_import.dates`) into the
 * `sandwich-import` folder in Drive. Fills in dates only where a visit has none; safe to run again.
 */
export function applyDatesFromDrive() {
  const root = onlyFolder(IMPORT_FOLDER);
  if (!root) throw new Error(`Make a "${IMPORT_FOLDER}" folder at the top of your Drive and put dates.json in it.`);
  const file = root.getFilesByName('dates.json');
  if (!file.hasNext()) throw new Error(`dates.json not found in the "${IMPORT_FOLDER}" folder`);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const result = applyDates(JSON.parse(file.next().getBlob().getDataAsString('UTF-8')), tables());
    console.log(`Dated ${result.applied.length} visits. ${result.kept.length} already had a date (kept). ` +
      `${result.missing.length} no longer in the Sheet.\n${JSON.stringify(result, null, 1)}`);
    return result;
  } finally {
    lock.releaseLock();
  }
}

interface GeocoderResult {
  formatted_address: string;
  geometry: { location: { lat: number; lng: number } };
  address_components: { long_name: string; types: string[] }[];
}

function geocodeFull(query: string): GeocodeResult | null {
  const res = Maps.newGeocoder().setRegion('us').geocode(query) as { status: string; results: GeocoderResult[] };
  if (res.status !== 'OK' || !res.results.length) return null;
  const r = res.results[0];
  const part = (type: string) => r.address_components.find((c) => c.types.includes(type))?.long_name ?? '';
  return {
    lat: r.geometry.location.lat,
    lng: r.geometry.location.lng,
    formatted_address: r.formatted_address,
    neighborhood: part('neighborhood'),
    locality: part('locality'),
  };
}

function fetchClaims(idToken: string): TokenClaims | null {
  const res = UrlFetchApp.fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { muteHttpExceptions: true });
  return res.getResponseCode() === 200 ? (JSON.parse(res.getContentText()) as TokenClaims) : null;
}

function savePhoto(mimeType: string, base64: string): string {
  const ext = mimeType.split('/')[1].replace('jpeg', 'jpg');
  const name = `${Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd-HHmmss')}-${Utilities.getUuid().slice(0, 8)}.${ext}`;
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, name);
  const file = photosFolder().createFile(blob);
  shareByLink(file);
  return file.getId();
}

export function doPost(e: GoogleAppsScript.Events.DoPost) {
  const props = PropertiesService.getScriptProperties();
  try {
    return json(handlePost(e.postData?.contents ?? '', tables(), {
      config: {
        clientId: props.getProperty('CLIENT_ID') ?? '',
        ownerEmails: (props.getProperty('OWNER_EMAIL') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
      },
      now: () => Math.floor(Date.now() / 1000),
      fetchClaims,
      savePhoto,
      geocode: geocodeFull,
      withLock: (fn) => {
        const lock = LockService.getScriptLock();
        lock.waitLock(20000);
        try {
          return fn();
        } finally {
          lock.releaseLock();
        }
      },
    }));
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: String(err) });
  }
}
