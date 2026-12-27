import { expect, test } from '@playwright/test';
import { mockApi } from './helpers';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('card').first()).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test(`all five list tools share one row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const bar = page.getByRole('group', { name: 'Sandwich list controls' });
    const buttons = [
      bar.getByRole('button', { name: 'Search', exact: true }),
      bar.getByRole('button', { name: 'Rank', exact: true }),
      bar.getByRole('button', { name: 'Near me' }),
      bar.getByLabel('Sort by'), bar.getByLabel('Group by'),
    ];
    await expect(bar).toBeVisible();
    const rect = (await bar.boundingBox())!;
    for (const button of buttons) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(box.y - rect.y)).toBeLessThan(3);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(page.getByRole('searchbox')).toBeHidden();
    expect((await page.locator('.filterbar').boundingBox())!.height).toBeLessThan(100);
    await page.getByLabel('Group by').selectOption('chain');
    await page.getByLabel('Sort by').selectOption('date');
    await expect(page.locator('.group-title')).toHaveText([/Chain/, /Local/]);
    await buttons[1].click();
    await expect(page.getByLabel('Group by')).toHaveValue('none');
    await expect(page.getByLabel('Sort by')).toHaveValue('score');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('the search field opens on demand and keeps its filter when folded', async ({ page }) => {
  const search = page.getByRole('button', { name: 'Search', exact: true });
  const input = page.getByRole('searchbox');
  await search.click();
  await expect(input).toBeFocused();
  await input.fill('Red Star');
  await expect(page.getByTestId('card')).toHaveCount(2);
  await expect(page.locator('path.pin:not(.pin-wishlist)')).toHaveCount(1);
  await input.press('Enter');
  await expect(input).toBeHidden();
  await expect(search).toBeFocused();
  await expect(search).toHaveAccessibleDescription('Red Star');
  await page.getByLabel('Sort by').selectOption('name');
  await expect(page.getByTestId('card')).toHaveCount(2);
  await search.click();
  await expect(input).toHaveValue('Red Star');
  await input.press('Escape');
  await expect(input).toBeHidden();
  await expect(page.getByTestId('card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Meat', exact: true }).click();
  await search.click();
  await expect(page.getByTestId('panel-meat')).toBeHidden();
  await expect(input).toHaveValue('Red Star');
  await page.getByRole('button', { name: 'Bread', exact: true }).click();
  await expect(input).toBeHidden();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByTestId('card')).toHaveCount(4);
  await expect(page.getByLabel('Sort by')).toHaveValue('name');
});

test('the phone menu fits beside the filters without a separate sticky banner', async ({ page }) => {
  const header = page.getByRole('banner');
  await expect(header).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const toggle = header.getByRole('button', { name: 'Click for menu' });
  const full = (await toggle.boundingBox())!;
  await page.addStyleTag({ content: '.home-list { padding-bottom: 1500px }' });
  await page.evaluate(() => window.scrollTo(0, 740));
  const bar = page.locator('.filterbar');
  await expect.poll(async () => (await bar.boundingBox())!.y).toBe(0);
  await expect.poll(async () => (await toggle.boundingBox())!.height).toBeLessThan(50);
  await expect(toggle).toBeInViewport({ ratio: 1 });
  const scroll = await page.evaluate(() => window.scrollY);
  await toggle.tap();
  await expect(header.getByRole('link', { name: 'New order' })).toBeInViewport();
  await page.touchscreen.tap(18, 515);
  await expect(toggle).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  await page.getByRole('button', { name: 'Bread', exact: true }).click();
  await expect(page.getByTestId('panel-bread')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(async () => (await toggle.boundingBox())!.width).toBe(full.width);
});
