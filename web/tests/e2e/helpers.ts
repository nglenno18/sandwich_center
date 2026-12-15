import type { Page } from '@playwright/test';
import { fixture } from '../../src/domain/fixtures';

export const API = 'https://api.test/exec';

/** Serve the fixture dataset from the fake API and keep map tiles and photos off the network. */
export async function mockApi(page: Page, body: unknown = { ok: true, ...fixture }) {
  await page.route(`${API}**`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
  await page.route('https://*.tile.openstreetmap.org/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('https://drive.google.com/**', (route) => route.fulfill({ status: 204, body: '' }));
}
