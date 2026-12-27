import { expect, test } from '@playwright/test';
import { mockApi } from './helpers';

test('installable: manifest, icons and service worker (R19)', async ({ page, request }) => {
  await mockApi(page);
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const i of manifest.icons) expect((await request.get(i.src)).ok()).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()))).toBe(true);
});

test('app shell opens offline with saved data (R19)', async ({ page, context }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('card').first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the worker take control and cache the shell
  await expect(page.getByTestId('card').first()).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('card').first()).toBeVisible();
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await expect(page.getByRole('link', { name: 'New order' })).toBeVisible();
  // Check the artwork itself was cached, in addition to the fallback text.
  await page.locator('.station-options').evaluate(async (paper) => {
    const image = new Image();
    image.src = getComputedStyle(paper, '::before').backgroundImage.slice(5, -2);
    await image.decode();
  });
});
