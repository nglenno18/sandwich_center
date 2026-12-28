import { expect, test } from '@playwright/test';
import { mockApi } from './helpers';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await mockApi(page);
  // Hold the browser's position callback so we can tap while startup is still waiting.
  await page.addInitScript(() => {
    let calls = 0;
    navigator.geolocation.getCurrentPosition = (success, error) => {
      document.documentElement.dataset.requests = String(++calls);
      window.addEventListener('position', (e) => {
        const point = (e as CustomEvent).detail;
        if (point) success({ coords: point, timestamp: Date.now() - (point.age ?? 0) } as GeolocationPosition);
        else error?.({ code: 3 } as GeolocationPositionError);
      }, { once: true });
    };
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-requests', '1');
});

test('Near me shares the startup lookup and can sort again without waiting for another fix', async ({ page }) => {
  const near = page.getByRole('button', { name: 'Near me' });
  await near.click();
  await expect(page.getByRole('button', { name: 'Locating…' })).toBeDisabled();
  await expect(page.locator('html')).toHaveAttribute('data-requests', '1');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('position', { detail: { latitude: 41.79, longitude: -88 } })));
  await expect(page.getByTestId('card').first()).toContainText('Club');
  await page.getByTestId('rank-chip').click();
  await expect(page.getByTestId('card').first()).toContainText('Italian');
  await near.click();
  await expect(page.getByTestId('card').first()).toContainText('Club');
  await expect(page.locator('html')).toHaveAttribute('data-requests', '1');
  // The map's explicit locate action still requests a new fix.
  await page.getByRole('button', { name: 'Show my location' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-requests', '2');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('position', { detail: { latitude: 41.88, longitude: -87.63 } })));
  await expect(page.getByTestId('card').first()).toContainText('Wreck');
});

test('Near me checks the age of a position, releases a failed request and lets the user retry', async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('position', { detail: { latitude: 41.79, longitude: -88, age: 310000 } })));
  const near = page.getByRole('button', { name: 'Near me' });
  await near.click();
  await expect(page.locator('html')).toHaveAttribute('data-requests', '2');
  await page.evaluate(() => window.dispatchEvent(new Event('position')));
  await expect(page.getByText('Could not get your location.')).toBeVisible();
  await near.click();
  await expect(page.locator('html')).toHaveAttribute('data-requests', '3');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('position', { detail: { latitude: 41.88, longitude: -87.63 } })));
  await expect(page.getByTestId('card').first()).toContainText('Wreck');
  await expect(page.getByText('Could not get your location.')).toHaveCount(0);
});

test('another sort takes priority while Near me is locating', async ({ page }) => {
  await page.getByRole('button', { name: 'Near me' }).click();
  await page.getByLabel('Sort by').selectOption('date');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('position', { detail: { latitude: 41.79, longitude: -88 } })));
  await expect(page.locator('.me-dot')).toHaveCount(1);
  await expect(page.getByLabel('Sort by')).toHaveValue('date');
  await expect(page.getByTestId('card').first()).toContainText('Wreck');
});
