import type { Page } from '@playwright/test';
import { fixture } from '../../src/domain/fixtures';

export const API = 'https://api.test/exec';

/** Serve the fixture dataset from the fake API and keep map tiles and photos off the network. */
export async function mockApi(page: Page, body: unknown = { ok: true, ...fixture }, opts: { welcome?: boolean } = {}) {
  // The first-visit welcome would cover every page; only its own test shows it.
  if (!opts.welcome) await page.addInitScript(() => localStorage.setItem('sandwich-log:welcome:seen', '1'));
  await page.route(`${API}**`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('https://drive.google.com/**', (route) => route.fulfill({ status: 204, body: '' }));
  await mockOsm(page);
}

/** A box around West Town from "Nominatim" and three places from "Overpass": one new local deli, one already logged (Red Star) and a chain. */
export const WEST_TOWN = { type: 'Polygon', coordinates: [[[-87.69, 41.88], [-87.65, 41.88], [-87.65, 41.91], [-87.69, 41.91], [-87.69, 41.88]]] };
export async function mockOsm(page: Page) {
  await page.route('https://photon.komoot.io/**', (route) => route.fulfill({ json: { features: [] } }));
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    const body = q.startsWith('West Town') ? [{ display_name: 'West Town, Chicago', geojson: WEST_TOWN }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route(/\/api\/interpreter$/, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ elements: [
      { type: 'node', id: 1, lat: 41.9, lon: -87.66, tags: { name: 'Bari Foods', shop: 'deli', 'addr:housenumber': '1120', 'addr:street': 'W Grand Ave' } },
      { type: 'node', id: 2, lat: 41.896, lon: -87.672, tags: { name: 'Red Star', shop: 'deli' } },
      { type: 'node', id: 3, lat: 41.899, lon: -87.665, tags: { name: "Jimmy John's", amenity: 'fast_food', cuisine: 'sandwich', brand: "Jimmy John's" } },
    ] }),
  }));
}
