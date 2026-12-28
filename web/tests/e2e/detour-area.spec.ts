import { expect, test, type Page } from '@playwright/test';
import { fixture, shop } from '../../src/domain/fixtures';
import { mockApi } from './helpers';

const west = shop({ shop_id: 'west', name: 'West Side Deli', lat: 41.88, lng: -87.915, status: 'wishlist' });
const deli = (id: number, name: string, lon: number) => ({ id, type: 'node', lat: 41.88, lon, tags: { name, shop: 'deli' } });

async function plan(page: Page, endLng = -87.52) {
  const end = shop({ shop_id: 'end', name: 'East Market', lat: 41.88, lng: endLng });
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 41.88, longitude: -87.80 });
  await mockApi(page, { ok: true, ...fixture, shops: [...fixture.shops, west, end] });
  const calls = { routes: 0, searches: 0, tables: [] as string[] };
  await page.route(/\/api\/interpreter$/, (r) => {
    calls.searches++;
    return r.fulfill({ json: { elements: [deli(100, 'West End Subs', -87.90), deli(101, 'Outside Deli', -89.02)] } });
  });
  await page.route('https://router.project-osrm.org/**', (r) => {
    const url = new URL(r.request().url());
    if (url.pathname.startsWith('/route/')) {
      calls.routes++;
      return r.fulfill({ json: { code: 'Ok', routes: [{ duration: 900, distance: 24000,
        geometry: { coordinates: [[-87.8, 41.88], [endLng, 41.88]] } }] } });
    }
    calls.tables.push(url.pathname);
    const points = url.pathname.split(';').slice(2);
    const durations = [[900, ...points.map(() => 300)],
      ...points.map((pt) => [parseFloat(pt) < -87.85 ? 2600 : 600, ...points.map(() => 0)])];
    return r.fulfill({ json: { code: 'Ok', durations } });
  });
  await page.goto('/');
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('East Market');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-summary')).toBeVisible();
  await expect(page.getByTestId('detour-list')).toContainText('Red Star');
  await expect(page.getByTestId('detour-news-loading')).toHaveCount(0);
  await expect(page.locator('.detour-a')).toBeInViewport();
  await expect(page.locator('.detour-b')).toBeInViewport();
  await expect(page.locator('.leaflet-zoom-anim')).toHaveCount(0);
  return calls;
}

test('Whole area finds off-route saved and new shops, times them and restores the original route without rerouting', async ({ page }) => {
  const calls = await plan(page);
  const list = page.getByTestId('detour-list');
  const whole = page.getByRole('radio', { name: 'Whole area' });
  const along = page.getByRole('radio', { name: 'Along route' });
  await expect(along).toBeChecked();
  await expect(list).not.toContainText('West Side Deli');
  await expect(list).not.toContainText('West End Subs');
  const before = calls.searches;
  await whole.tap();
  await expect(whole).toBeChecked();
  const saved = page.getByTestId('detour-stop').filter({ hasText: 'West Side Deli' });
  const other = page.getByTestId('detour-stop').filter({ hasText: 'West End Subs' });
  await expect(saved.locator('.detour-plus b')).toHaveText(/^\+[4-9]\d$/);
  await expect(other).toBeVisible();
  await expect(other).toContainText(/\d+ min driving/);
  await expect(other.getByRole('link', { name: 'Add stop' })).toHaveAttribute('href', /waypoints=41.880000%2C-87.900000/);
  await expect(list).not.toContainText('Outside Deli');
  await expect(list).not.toContainText('East Market');
  const max = page.getByRole('spinbutton', { name: 'Maximum extra minutes' });
  await expect(max).toHaveValue('');
  const timed = calls.tables.length;
  await max.fill('37');
  await expect(saved).toHaveCount(0);
  await max.fill('75');
  await expect(saved).toBeVisible();
  await max.clear();
  await page.getByRole('button', { name: 'Route order' }).click();
  await expect(other.locator('.detour-badge')).toContainText('min');
  await along.click();
  await expect(other).toHaveCount(0);
  await expect(page.getByRole('button', { name: '10 min' })).toHaveAttribute('aria-pressed', 'true');
  await expect(list).toContainText('Red Star');
  expect(calls.routes).toBe(1);
  expect(calls.tables).toHaveLength(timed);
  expect(calls.searches).toBe(before + 1);
});

test('Whole area waits for Search this area after a zoom and ignores a superseded search', async ({ page }) => {
  const calls = await plan(page);
  await page.getByRole('radio', { name: 'Whole area' }).click();
  await expect(page.getByTestId('detour-list')).toContainText('West End Subs');
  const before = calls.searches;
  await page.locator('.leaflet-control-zoom-in').click();
  const search = page.getByRole('button', { name: 'Search this area' });
  await expect(search).toBeVisible();
  expect(calls.searches).toBe(before);
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  await page.route(/\/api\/interpreter$/, async (r) => {
    await gate;
    await r.fulfill({ json: { elements: [deli(409, 'Late Deli', -87.66)] } });
  });
  const started = page.waitForRequest(/\/api\/interpreter$/);
  await search.click();
  await started;
  await expect(page.getByTestId('detour-list')).not.toContainText('West End Subs');
  await page.getByRole('radio', { name: 'Along route' }).click();
  release();
  await expect(page.getByTestId('detour-list')).toContainText('Red Star');
  await expect(page.getByTestId('detour-list')).not.toContainText('Late Deli');
  expect(calls.routes).toBe(1);
});

test('Whole area retains saved shops if discovery fails and retries the same view', async ({ page }) => {
  const calls = await plan(page);
  let down = true;
  await page.route(/\/api\/interpreter$/, (r) => down ? r.fulfill({ status: 504, body: '' }) : r.fallback());
  await page.getByRole('radio', { name: 'Whole area' }).click();
  await expect(page.getByRole('alert')).toContainText('New spots');
  await expect(page.getByTestId('detour-list')).toContainText('West Side Deli');
  down = false;
  await expect(page.getByTestId('detour-map-status')).toContainText('New spots');
  await page.getByTestId('detour-list').getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('detour-list')).toContainText('West End Subs');
  expect(calls.routes).toBe(1);
});

test('Whole area can time additional batches without repeating discovery or earlier times', async ({ page }) => {
  const calls = await plan(page);
  let searches = 0;
  await page.route(/\/api\/interpreter$/, (r) => {
    searches++;
    return r.fulfill({ json: { elements: Array.from({ length: 48 }, (_, i) =>
      deli(500 + i, 'City Deli Shop ' + i, -87.76 + i * 0.004)) } });
  });
  await page.getByRole('radio', { name: 'Whole area' }).click();
  const rows = page.getByTestId('detour-stop').filter({ hasText: 'City Deli Shop' });
  await expect(rows).toHaveCount(40);
  const before = calls.tables.length;
  await page.route('https://router.project-osrm.org/table/**', (r) => r.fulfill({ status: 503 }), { times: 1 });
  await page.getByRole('button', { name: 'Calculate more stops' }).click();
  await expect(page.getByRole('alert')).toContainText('drive times');
  await expect(rows).toHaveCount(40);
  await page.getByTestId('detour-list').getByRole('button', { name: 'Retry' }).click();
  await expect(rows).toHaveCount(48);
  expect(searches).toBe(1);
  expect(calls.tables).toHaveLength(before + 1);
  expect(calls.tables.at(-1)!.split(';')).toHaveLength(10);
});

test('Whole area asks for a closer view when zoomed far out and leaves the current route usable', async ({ page }) => {
  // The endpoints alone span 1.3°, so fitting this drive guarantees an oversized view.
  const calls = await plan(page, -86.5);
  const before = calls.searches;
  await page.getByRole('radio', { name: 'Whole area' }).click();
  await expect(page.getByRole('alert')).toContainText('Zoom in');
  await expect(page.getByRole('radio', { name: 'Along route' })).toBeChecked();
  await expect(page.getByTestId('detour-list')).toContainText('Red Star');
  expect(calls.searches).toBe(before);
});
