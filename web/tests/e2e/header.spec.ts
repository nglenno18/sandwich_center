import { expect, test } from '@playwright/test';
import { mockApi } from './helpers';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('card').first()).toBeVisible();
});

test('the wrapper opens, closes and follows the four handwritten actions', async ({ page }) => {
  const header = page.getByRole('banner');
  const toggle = header.getByRole('button', { name: 'Click for menu' });
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeHidden();
  await toggle.click();
  await expect(nav.getByRole('link')).toHaveText(['Sandwiches', 'Stats', 'New order']);
  await header.getByRole('button', { name: 'Close menu' }).click();
  await expect(nav).toBeHidden();
  await toggle.click();
  await nav.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByRole('heading', { name: 'Stats' })).toBeVisible();
  await expect(nav).toBeHidden();
  await toggle.click();
  await nav.getByRole('link', { name: 'Sandwiches' }).click();
  await expect(page.getByTestId('map')).toBeVisible();
  await toggle.click();
  await nav.getByRole('button', { name: 'Profile' }).click();
  const profile = page.getByRole('dialog', { name: 'Profile' });
  await expect(profile).toBeVisible();
  await expect(profile.getByRole('link', { name: 'Review' })).toHaveCount(0);
  await profile.getByRole('button', { name: 'Close' }).click();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await nav.getByRole('link', { name: 'New order' }).click();
  await expect(page.getByText('Sign in with Google to log your own sandwiches.')).toBeVisible();
  await expect(page.getByTestId('visit-form')).toHaveCount(0);
});

test('the wrapper works with a keyboard and closes on Escape and outside tap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const toggle = page.getByRole('button', { name: 'Click for menu' });
  await toggle.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Sandwiches', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.touchscreen.tap(22, 535);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('a click on blank paper dismisses the desktop menu without navigating', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const toggle = page.getByRole('button', { name: 'Click for menu' });
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await toggle.click();
  await nav.click({ position: { x: 208, y: 196 } });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('map')).toBeVisible();
  await expect(nav).toBeHidden();
});

test('Escape only dismisses the active layer over a selected shop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('path.pin').first().click({ force: true });
  const card = page.getByTestId('shop-card');
  await expect(card).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Click for menu' });
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(card).toBeVisible();
  await toggle.click();
  await page.getByRole('button', { name: 'Profile' }).click();
  await expect(page.getByRole('dialog', { name: 'Profile' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(card).toBeVisible();
});

test('blank space to the right of a short label does not activate it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const toggle = page.getByRole('button', { name: 'Click for menu' });
  await toggle.tap();
  const paper = page.getByRole('navigation', { name: 'Sections' });
  const box = (await paper.boundingBox())!;
  await paper.tap({ position: { x: box.width * 0.73, y: box.height * 0.21 } });
  await expect(page).toHaveURL('/');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('map')).toBeVisible();
});
