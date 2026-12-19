/**
 * Thin Google Apps Script wrappers. Everything with logic lives in plain modules with tests;
 * this file only touches SpreadsheetApp, ContentService and friends.
 */
import { handleGet, handlePost } from './api';
import type { Box, GooglePlace, PlacesDeps } from './places';
import type { GeocodeResult } from '../../web/src/domain/api-types';
import type { PlacePhoto } from '../../web/src/domain/types';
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
    History: sheetTable(ss, 'History'),
    Chains: sheetTable(ss, 'Chains'),
  };
}

export function json(body: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function withLock<T>(fn: () => T): T {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** How many storefront photos to keep per shop. */
const PLACE_PHOTOS = 4;

interface PlacesSearch {
  places?: { id: string; photos?: { name: string; authorAttributions?: { displayName?: string; uri?: string }[] }[] }[];
  error?: { message: string };
}

/** Find the shop with Places API (New) text search, then copy its first few photos into the photos folder. */
function placePhotosFinder(key: string) {
  return (q: { name: string; address: string; lat: number | null; lng: number | null }): PlacePhoto[] => {
    const body: Record<string, unknown> = { textQuery: [q.name, q.address].filter(Boolean).join(', '), maxResultCount: 1 };
    if (q.lat != null && q.lng != null) body.locationBias = { circle: { center: { latitude: q.lat, longitude: q.lng }, radius: 1000 } };
    const res = UrlFetchApp.fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true,
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.photos' },
    });
    const out = JSON.parse(res.getContentText() || '{}') as PlacesSearch;
    if (res.getResponseCode() !== 200) throw new Error(`Google Places: ${out.error?.message ?? res.getResponseCode()}`);
    const place = out.places?.[0];
    if (!place) return [];
    return (place.photos ?? []).slice(0, PLACE_PHOTOS).flatMap((p, i) => {
      const img = UrlFetchApp.fetch(`https://places.googleapis.com/v1/${p.name}/media?maxWidthPx=1200&key=${encodeURIComponent(key)}`, { muteHttpExceptions: true });
      if (img.getResponseCode() !== 200) return [];
      const file = photosFolder().createFile(img.getBlob().setName(`place-${place.id}-${i + 1}.jpg`));
      shareByLink(file);
      const a = p.authorAttributions?.[0];
      return [{ id: file.getId(), by: a?.displayName ?? '', by_uri: a?.uri ?? '' }];
    });
  };
}

const SEARCH_FIELDS = [
  'places.id', 'places.displayName', 'places.location', 'places.formattedAddress',
  'places.primaryType', 'places.primaryTypeDisplayName', 'places.types', 'nextPageToken',
].join(',');
/** What New mode asks Google for in each map tile. */
const SHOP_QUERY = 'deli sandwiches';
const MAX_PAGES = 3;

interface TextSearchPage {
  places?: {
    id: string; displayName?: { text?: string }; location?: { latitude: number; longitude: number };
    formattedAddress?: string; primaryType?: string; primaryTypeDisplayName?: { text?: string }; types?: string[];
  }[];
  nextPageToken?: string;
  error?: { message: string };
}

function toPlaces(page: TextSearchPage): GooglePlace[] {
  return (page.places ?? []).filter((p) => p.location && p.displayName?.text).map((p) => ({
    id: p.id, name: p.displayName!.text!, lat: p.location!.latitude, lng: p.location!.longitude,
    address: p.formattedAddress ?? '', type: p.primaryType ?? '', label: p.primaryTypeDisplayName?.text ?? '', types: p.types ?? [],
  }));
}

/** Places API (New) text search: every request of a round goes out at once, then the next pages of those that have more. */
function textSearch(key: string, bodies: Record<string, unknown>[], maxPages: number): { places: GooglePlace[][]; calls: number } {
  const out: GooglePlace[][] = bodies.map(() => []);
  let calls = 0;
  let round = bodies.map((body, i) => ({ i, body }));
  for (let page = 0; page < maxPages && round.length; page++) {
    const res = UrlFetchApp.fetchAll(round.map(({ body }) => ({
      url: 'https://places.googleapis.com/v1/places:searchText', method: 'post' as const, contentType: 'application/json',
      payload: JSON.stringify(body), muteHttpExceptions: true, headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': SEARCH_FIELDS },
    })));
    calls += round.length;
    const next: typeof round = [];
    res.forEach((r, k) => {
      const json = JSON.parse(r.getContentText() || '{}') as TextSearchPage;
      if (r.getResponseCode() !== 200) throw new Error(`Google Places: ${json.error?.message ?? r.getResponseCode()}`);
      const { i, body } = round[k];
      out[i].push(...toPlaces(json));
      if (json.nextPageToken) next.push({ i, body: { ...body, pageToken: json.nextPageToken } });
    });
    round = next;
  }
  return { places: out, calls };
}

function placesDeps(key: string): PlacesDeps {
  // Opened only when a search needs it, so other requests don't touch it.
  const sheet = () => {
    const ss = spreadsheet();
    const found = ss.getSheetByName('Places cache');
    if (found) return found;
    const made = ss.insertSheet('Places cache');
    made.getRange('A:C').setNumberFormat('@'); // keep dates and JSON as plain text
    return made;
  };
  return {
    searchBoxes: (boxes: Box[]) => textSearch(key, boxes.map((b) => ({
      textQuery: SHOP_QUERY, pageSize: 20,
      locationRestriction: { rectangle: { low: { latitude: b.south, longitude: b.west }, high: { latitude: b.north, longitude: b.east } } },
    })), MAX_PAGES),
    searchName: (query, at) => {
      const r = textSearch(key, [{ textQuery: query, pageSize: 20, locationBias: { circle: { center: { latitude: at.lat, longitude: at.lng }, radius: 40000 } } }], 1);
      return { places: r.places[0], calls: r.calls };
    },
    cache: {
      read: () => {
        const sh = sheet();
        const r = sh.getLastRow();
        return r ? (sh.getRange(1, 1, r, 3).getValues() as Cell[][]) : [];
      },
      write: (values: Cell[][]) => {
        const sh = sheet();
        sh.clearContents();
        if (values.length) sh.getRange(1, 1, values.length, 3).setValues(values.map((v) => [v[0] ?? '', v[1] ?? '', v[2] ?? '']));
      },
    },
    now: () => Date.now(),
    withLock,
  };
}

export function doGet(e: GoogleAppsScript.Events.DoGet) {
  try {
    const key = PropertiesService.getScriptProperties().getProperty('PLACES_API_KEY');
    return json(handleGet((e && e.parameter) || {}, tables(), {
      findPlacePhotos: key ? placePhotosFinder(key) : null, withLock, places: key ? placesDeps(key) : null,
    }));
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
        score_status: ['draft', 'confirmed'], ...(tab === 'Chains' ? { status: ['approved', 'pending', 'rejected'] } : {}), shape: SHAPES, prep: PREPS,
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
      withLock,
    }));
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: String(err) });
  }
}
