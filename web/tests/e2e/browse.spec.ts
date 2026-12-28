import { expect, test } from '@playwright/test';
import { API, mockApi } from './helpers';
import { fixture, visit } from '../../src/domain/fixtures';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('card').first()).toBeVisible();
});

test('the home page never scrolls sideways on a phone', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('map pins and cards render, homemade hidden by default (R13, R14)', async ({ page }) => {
  await expect(page.getByTestId('card')).toHaveCount(4);
  // Few pins, so each carries its shop name (and best score) as a label.
  await expect(page.locator('.pin-label').filter({ hasText: 'Red Star' })).toBeVisible();
  await expect(page.locator('.pin-label').filter({ hasText: 'Wish Deli' })).toBeVisible();
  // 3 visited shops with sandwiches + 1 wishlist pin; the shop without coordinates has none.
  await expect(page.locator('path.pin')).toHaveCount(4);
  await expect(page.locator('path.pin-wishlist')).toHaveCount(1);
  await expect(page.getByText('Home BLT')).toHaveCount(0);
});

test('filters update both list and map (R15)', async ({ page }) => {
  await page.getByRole('button', { name: 'Meat' }).click();
  await page.getByTestId('panel-meat').getByRole('checkbox', { name: 'Ham', exact: true }).check();
  await expect(page.getByTestId('card')).toHaveCount(1);
  await expect(page.getByTestId('card')).toContainText('Wreck');
  await expect(page.locator('path.pin')).toHaveCount(2); // Potbelly + wishlist
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByTestId('card')).toHaveCount(4);
});

test('local + baguette/sourdough + toasted (success criterion)', async ({ page }) => {
  await page.getByRole('button', { name: 'Chain / local' }).click();
  await page.getByTestId('panel-chain').getByRole('checkbox', { name: 'Local', exact: true }).check();
  await page.getByRole('button', { name: /^Bread/ }).click();
  await page.getByTestId('panel-bread').getByRole('checkbox', { name: 'Baguette', exact: true }).check();
  await page.getByTestId('panel-bread').getByRole('checkbox', { name: 'Sourdough', exact: true }).check();
  await page.getByRole('button', { name: /^Prep/ }).click();
  await page.getByTestId('panel-prep').getByRole('checkbox', { name: 'Toasted', exact: true }).check();
  await expect(page.getByTestId('card')).toHaveCount(2);
});

test('homemade can be shown (R13)', async ({ page }) => {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByTestId('panel-more').getByLabel('Homemade').selectOption('only');
  await expect(page.getByTestId('card')).toHaveCount(1);
  await expect(page.getByTestId('card')).toContainText('Home BLT');
});

test('group by and sort (R16, R17)', async ({ page }) => {
  await page.getByLabel('Group by').selectOption('chain');
  await expect(page.locator('.group-title')).toHaveText([/Chain/, /Local/]);
  await page.getByLabel('Group by').selectOption('none');
  await page.getByLabel('Sort by').selectOption('date');
  await expect(page.getByTestId('card').first()).toContainText('Wreck');
});

test('near me sorts by distance (R17)', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.79, longitude: -88.0 });
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.getByTestId('card').first()).toContainText('Club');
  await expect(page.getByTestId('card').first()).toContainText('mi');
});

test('detail shows visits, average and compare links (R18, R20, R21)', async ({ page }) => {
  await page.getByTestId('card').filter({ hasText: 'Club' }).click();
  await expect(page.getByRole('heading', { name: "J.P. Graham's", level: 1 })).toBeVisible();
  await expect(page.locator('.detail-sandwich')).toHaveText('Club');
  await expect(page.getByTestId('visit')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Score over time' })).toHaveCount(0);
  await expect(page.getByTestId('score-average')).toHaveText('Avg 7.5 · 2 visits');
  await page.getByRole('link', { name: /Red Star · Turkey/ }).click();
  await expect(page.getByRole('heading', { name: 'Red Star', level: 1 })).toBeVisible();
  await expect(page.locator('.detail-sandwich')).toHaveText('Turkey');
});

test('"also tried here" opens the shop page with every sandwich from that shop', async ({ page }) => {
  await page.goto('/#/s/rs-turkey');
  await expect(page.getByTestId('also-tried')).toContainText('Enter shop');
  await expect(page.getByTestId('also-tried')).toContainText('+1');
  await expect(page.getByTestId('also-tried')).toHaveAttribute('aria-label', /^Enter Red Star: shop page, also tried here: Italian/);
  await page.getByTestId('also-tried').click();
  await expect(page).toHaveURL(/#\/shop\/red-star$/);
  await expect(page.getByRole('heading', { name: 'Red Star', level: 1 })).toBeVisible();
  await expect(page.getByTestId('shop-page')).toContainText('2 sandwiches tried');
  await expect(page.getByTestId('card')).toHaveCount(2);
  await page.getByTestId('card').filter({ hasText: 'Italian' }).click();
  await expect(page.locator('.detail-sandwich')).toHaveText('Italian');
  await page.getByTestId('shop-link').click();
  await expect(page.getByTestId('shop-page')).toBeVisible();
  await expect(page.getByTestId('act-edit')).toHaveCount(0);
});

test('shop page reads like a listing: details from OpenStreetMap, quick actions and projected rating', async ({ page }) => {
  await page.goto('/#/shop/red-star');
  await expect(page.getByTestId('shop-page')).toContainText('Deli · Local · West Town');
  await expect(page.getByTestId('shop-info')).toContainText('OpenStreetMap');
  await expect(page.getByTestId('act-directions')).toHaveAttribute('href', /google\.com\/maps\/dir/);
  await expect(page.getByTestId('act-google')).toHaveAttribute('href', /google\.com\/maps\/search/);
  await expect(page.getByTestId('shop-rating')).toContainText('7.5');
  // Each sandwich in "What you've had" shows its place in the overall ranking, best first.
  const ranks = page.getByTestId('shop-page').getByTestId('card-rank');
  await expect(ranks).toHaveCount(2);
  await expect(ranks.first()).toHaveText(/^#\d+of \d+$/);
  const nums = (await ranks.allTextContents()).map((t) => Number(t.match(/^#(\d+)/)![1]));
  expect(nums[0]).toBeLessThan(nums[1]);
  await page.getByTestId('card').first().screenshot({ path: '/tmp/shop-rank-card.png' });
  await page.screenshot({ path: '/tmp/shop-rank-page.png', fullPage: true });
  // Red Star alone leaves too few other scored sandwiches in the fixture; the untried shop has enough.
  await page.goto('/#/shop/wish');
  await page.getByTestId('claude-rating').getByTestId('guess-badge').click();
  const popup = page.getByTestId('rating-popup');
  await expect(popup).toContainText('Your average across 4 sandwiches');
  await expect(popup).toContainText('Local shops');
  await expect(popup).toContainText('confidence');
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
});

test('tapping the projected rating anywhere opens the explainer pop-up', async ({ page }) => {
  // The map's Want to try list.
  await page.getByTestId('wish-toggle').first().click();
  await page.getByTestId('wish-row').first().getByTestId('guess-badge').click();
  await expect(page.getByTestId('rating-popup')).toContainText('Wish Deli');
  await page.getByTestId('rating-popup').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('rating-popup')).toHaveCount(0);
  // A shop page with too little to go on explains why there's no rating.
  await page.goto('/#/shop/red-star');
  await expect(page.getByTestId('claude-rating')).toHaveCount(0);
});

test('read-only: no edit controls when signed out (R29)', async ({ page }) => {
  await page.getByTestId('card').first().click();
  await expect(page.getByText('Edit visit')).toHaveCount(0);
  await expect(page.getByText('Log another visit')).toHaveCount(0);
  await expect(page.getByText('Edit sandwich')).toHaveCount(0);
});

test('want-to-try shops are listed under the map, and the old tab link opens that mode (R24)', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Want to try' })).toHaveCount(0); // no separate tab
  await page.goto('/#/wishlist');
  await expect(page.getByTestId('wish-row')).toHaveCount(1);
  await expect(page.getByTestId('wish-row')).toContainText('own bread');
  await expect(page).toHaveURL(/#\/$/);
});

test('cached data shows when the API is down (D10)', async ({ page }) => {
  await page.unroute(`${API}**`);
  await page.route(`${API}**`, (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('card')).toHaveCount(4);
  await expect(page.getByRole('status')).toContainText('Showing saved data');
});

test('stats page shows averages and visits per year (R23)', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByTestId('chart-Chain vs local')).toContainText('Local');
  await expect(page.getByTestId('chart-Top shops').locator('li').first()).toContainText("J.P. Graham's");
  await expect(page.getByTestId('chart-years')).toContainText('Undated');
});

test('stats filter by year and show sandwiches per month', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByTestId('chart-months')).toContainText('busiest');
  await page.getByRole('button', { name: '2024' }).click();
  await expect(page.getByRole('button', { name: '2024' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('chart-years')).toHaveCount(0);
  await expect(page.getByText(/undated visits? (is|are) only counted in All time/)).toBeVisible();
  await expect(page.locator('.tile').nth(2)).toContainText('2'); // two visits in 2024
  await page.getByRole('button', { name: 'All time' }).click();
  await expect(page.getByTestId('chart-years')).toContainText('Undated');
});

test('every stat drills into its sandwiches', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByTestId('chart-By meat').getByRole('link', { name: /Ham/ }).click();
  await expect(page).toHaveURL(/#\/stats\/meat\/Ham$/);
  await expect(page.getByRole('heading', { name: 'Ham' })).toBeVisible();
  await expect(page.getByTestId('card')).toHaveCount(1);
  await expect(page.getByTestId('card')).toContainText('Wreck');
  await page.getByRole('link', { name: '← Stats' }).click();
  await page.getByRole('link', { name: /sandwiches$/ }).click();
  await expect(page.getByTestId('card')).toHaveCount(5); // totals include homemade
  await page.goBack();
  await page.getByTestId('chart-years').getByRole('link', { name: /Undated/ }).click();
  await expect(page.getByRole('heading', { name: 'Undated visits' })).toBeVisible();
});

test('a stat tapped under a year lists only that year, and month bars open their visits', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByRole('button', { name: '2024' }).click();
  const n = (await page.locator('.tile').first().locator('.tile-num').innerText()).trim();
  await page.getByRole('link', { name: /sandwiches$/ }).click();
  await expect(page).toHaveURL(/#\/stats\/all\?p=2024$/);
  await expect(page.getByRole('heading', { name: 'All sandwiches · 2024' })).toBeVisible();
  await expect(page.getByTestId('card')).toHaveCount(Number(n));
  await page.goBack();
  await page.getByTestId('chart-months').getByRole('link', { name: /Feb 2024: 1 visit/ }).click();
  await expect(page.getByRole('heading', { name: 'Visits in February 2024' })).toBeVisible();
  await expect(page.getByTestId('card')).toHaveCount(1);
});

test('a stat list sorts by most recent visit, and the choice sticks', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByRole('link', { name: /sandwiches$/ }).click();
  await expect(page.getByTestId('drill-sort')).toHaveValue('score');
  await page.getByTestId('drill-sort').selectOption('date');
  const dates = await page.getByTestId('card').evaluateAll((cards) => cards.map((c) => c.textContent ?? ''));
  expect(dates.length).toBeGreaterThan(1);
  await page.getByRole('link', { name: '← Stats' }).click();
  await page.getByTestId('chart-By meat').getByRole('link', { name: /Ham/ }).click();
  await expect(page.getByTestId('drill-sort')).toHaveValue('date');
});

test('New mode adds shops found on Google, and a new shop\'s name opens its Google search page', async ({ page, context }) => {
  // Google knows a sub shop OpenStreetMap doesn't, plus Bari Foods again (which shows once).
  await page.route(/action=places&/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, places: [
    { id: 'g1', name: 'Hidden Sub Shop', lat: 41.902, lng: -87.668, address: '1400 W Grand Ave, Chicago, IL 60642, USA', type: 'sandwich_shop', label: 'Sandwich shop', types: ['sandwich_shop'] },
    { id: 'g2', name: 'Bari Foods', lat: 41.9001, lng: -87.6601, address: '1120 W Grand Ave, Chicago, IL 60642, USA', type: 'deli', label: 'Deli', types: ['deli'] },
    { id: 'g3', name: 'Burger Barn', lat: 41.901, lng: -87.667, address: '1 W Grand Ave, Chicago, IL 60642, USA', type: 'hamburger_restaurant', label: 'Hamburger restaurant', types: ['hamburger_restaurant'] },
  ] }) }));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.getByTestId('discover-toggle').click();
  await expect(page.getByTestId('discover-item')).toHaveCount(2);
  const hidden = page.getByTestId('discover-item').filter({ hasText: 'Hidden Sub Shop' });
  await expect(hidden).toContainText('Sandwich shop');
  await expect(hidden.getByTestId('place-google')).toHaveAttribute('href', 'https://www.google.com/search?q=Hidden%20Sub%20Shop%201400%20W%20Grand%20Ave%20Chicago');
  await expect(hidden.getByTestId('place-google')).toHaveAttribute('target', '_blank');
  await hidden.locator('.shop-row-body .muted').click();
  await expect(page.getByTestId('discover-details')).toContainText('Found on Google');
  await expect(page.locator('.new-pin')).toHaveCount(2);
});

test('an area opens a shaded map with his shops and other sandwich shops', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByTestId('chart-By area').getByRole('link', { name: /West Town/ }).click();
  const map = page.getByTestId('area-map');
  await expect(map).toBeVisible();
  await expect(map.locator('path.leaflet-interactive').first()).toBeVisible();
  await expect(map.locator('path.pin:not(.pin-other)')).toHaveCount(1); // Red Star
  await expect(map.locator('.pin-other')).toHaveCount(1); // Bari Foods; the Red Star listing is his own shop
  await expect(page.getByTestId('other-shops')).toContainText('1 other local sandwich shop here');
  await page.getByTestId('other-shops').locator('summary').click();
  await expect(page.getByTestId('other-shops')).toContainText('Bari Foods');
  await expect(page.getByTestId('card')).toHaveCount(2);
  await map.locator('path.pin:not(.pin-other)').click();
  await expect(page.getByTestId('shop-card').getByRole('heading', { name: 'Red Star' })).toBeVisible();
  await expect(page.getByTestId('shop-card').getByTestId('shop-item')).toHaveCount(2);
  // Each sandwich shows its place in his overall ranking.
  await expect(page.getByTestId('shop-card').getByTestId('shop-item-rank').first()).toHaveText(/^#1of \d+$/);
  await page.getByTestId('shop-card').getByRole('button', { name: 'Close' }).click();
  // Tapping it shows it on the map, not on OpenStreetMap.
  await page.getByTestId('other-shop').filter({ hasText: 'Bari Foods' }).click();
  await expect(map.locator('.leaflet-popup')).toContainText('Bari Foods');
  await expect(map.locator('.leaflet-popup').getByTestId('popup-google')).toHaveAttribute('href', /google\.com\/search\?q=Bari%20Foods/);
});

test('a Chicago neighborhood uses the city outline', async ({ page }) => {
  await page.goto('/#/stats/area/Loop');
  await expect(page.getByTestId('area-map').locator('path.pin:not(.pin-other)')).toHaveCount(1);
  await expect(page.getByTestId('other-shops')).toBeVisible();
  await expect(page.getByTestId('area-status')).not.toContainText('dashed circle');
});

test('an area with no outline gets a circle around his shops', async ({ page }) => {
  await page.goto('/#/stats/area/Downers%20Grove');
  await expect(page.getByTestId('area-status')).toContainText('dashed circle');
  await expect(page.getByTestId('area-map').locator('path.pin:not(.pin-other)')).toHaveCount(1);
});

test('clicking a shop pin opens a floating card with every sandwich from that shop', async ({ page }) => {
  // Narrow the list so only Red Star's Italian matches; the card should still list both Red Star sandwiches.
  await page.getByRole('button', { name: /^Bread/ }).click();
  await page.getByTestId('panel-bread').getByRole('checkbox', { name: 'Baguette', exact: true }).check();
  await expect(page.getByTestId('card')).toHaveCount(1);
  await expect(page.locator('path.pin')).toHaveCount(2); // map has redrawn for the filter: Red Star + wishlist
  const pin = page.locator('path.pin:not(.pin-wishlist)');
  await pin.scrollIntoViewIfNeeded();
  await pin.click();
  const card = page.getByTestId('shop-card');
  await expect(card).toBeInViewport({ ratio: 1 }); // the whole card shows
  await expect(card.getByRole('heading', { name: 'Red Star' })).toBeVisible();
  await expect(card.getByTestId('shop-item')).toHaveText([/Italian/, /Turkey/]); // best score first
  await card.getByTestId('shop-item').filter({ hasText: 'Turkey' }).click();
  await expect(page.locator('.detail-sandwich')).toHaveText('Turkey');
});

test('shop card closes with the close button and Escape; wishlist shops show their note', async ({ page }) => {
  await page.locator('path.pin-wishlist').click();
  const card = page.getByTestId('shop-card');
  await expect(card).toContainText('Wish Deli');
  await expect(card).toContainText('own bread');
  await expect(card.getByTestId('shop-item')).toHaveCount(0);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
  await page.locator('path.pin:not(.pin-wishlist)').first().click();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});

test('locate button zooms the map to where you are, without re-sorting the list', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.68 });
  await expect(page.getByTestId('areas-toggle')).toHaveCount(0); // the Areas toggle is gone
  await page.getByRole('button', { name: 'Show my location' }).click();
  const dot = page.locator('.me-dot');
  await expect(dot).toBeVisible();
  await page.waitForTimeout(1500); // let the fly-to animation finish
  const box = (await page.getByTestId('map').boundingBox())!;
  const d = (await dot.boundingBox())!;
  expect(Math.abs(d.x + d.width / 2 - (box.x + box.width / 2))).toBeLessThan(20);
  expect(Math.abs(d.y + d.height / 2 - (box.y + box.height / 2))).toBeLessThan(20);
  await expect(page.getByLabel('Sort by')).toHaveValue('score');
});

test('"Want to try" mode shows only want-to-try shops, on the map and as the list', async ({ page }) => {
  const toggle = page.getByTestId('map').locator('..').getByTestId('wish-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('path.pin')).toHaveCount(4);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('path.pin')).toHaveCount(1);
  await expect(page.locator('path.pin-wishlist')).toHaveCount(1);
  // The map zooms to the want-to-try shops: the only one ends up in the middle.
  const map = (await page.getByTestId('map').boundingBox())!;
  await expect.poll(async () => {
    const pin = (await page.locator('path.pin-wishlist').boundingBox())!;
    return Math.abs(pin.x + pin.width / 2 - (map.x + map.width / 2)) < 20 && Math.abs(pin.y + pin.height / 2 - (map.y + map.height / 2)) < 20;
  }).toBe(true);
  // The list becomes the want-to-try shops with Claude's rating.
  await expect(page.getByTestId('card')).toHaveCount(0);
  await expect(page.getByTestId('wish-row')).toHaveCount(1);
  await expect(page.getByTestId('wish-row')).toContainText('Wish Deli');
  await expect(page.getByTestId('wish-row').locator('.claude-score')).toBeVisible();
  // Tapping the badge in the list explains it, without selecting the row.
  await page.getByTestId('wish-row').getByTestId('guess-badge').click();
  await expect(page.getByTestId('rating-popup')).toContainText('Your average across');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('rating-popup')).toHaveCount(0);
  await expect(page.getByTestId('shop-card')).toHaveCount(0);
  await page.getByTestId('mode-all').click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('path.pin')).toHaveCount(4);
  await expect(page.getByTestId('card')).toHaveCount(4);
});

test('stats maps have the "Want to try" toggle too', async ({ page }) => {
  await page.goto('/#/stats/area/Logan%20Square');
  const toggle = page.getByTestId('wish-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('area-map').locator('path.pin-wishlist')).toHaveCount(1, { timeout: 8000 });
  await toggle.click();
  await expect(page.getByTestId('area-map').locator('path.pin-wishlist')).toHaveCount(0);
});

test('on a phone the shop card sits at the top of the list, and the list still scrolls below it', async ({ page }) => {
  await page.locator('path.pin').first().click({ force: true });
  const card = page.getByTestId('shop-card');
  await expect(card).toBeVisible();
  const map = (await page.getByTestId('map').boundingBox())!;
  const box = (await card.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(map.y + map.height - 2); // under the map, not over it
  // Every sandwich line shows in full, nothing cut off with "…".
  for (const meta of await card.locator('.shop-item-meta').all()) {
    expect(await meta.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  // Scrolling the page brings the list up past the card.
  const firstCard = page.getByTestId('card').first();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(firstCard).toBeInViewport();
  await expect(card).toBeVisible();
});

test('on a phone the shop card shrinks back to fit when a dot with fewer sandwiches is tapped next', async ({ page }) => {
  const card = page.getByTestId('shop-card');
  const openShop = async (name: string) => {
    for (const pin of await page.locator('path.pin:not(.pin-wishlist)').all()) {
      // Opening a card moves the map; Leaflet hides its dots while it zooms, so wait for that to finish.
      await expect(page.locator('.leaflet-zoom-anim')).toHaveCount(0);
      await pin.click({ force: true });
      if (await card.getByRole('heading', { name }).isVisible()) return;
    }
    throw new Error(`no pin for ${name}`);
  };
  // The card's height is just its contents: no empty room at the bottom.
  const snug = () => card.evaluate((el) => {
    const last = el.lastElementChild!.getBoundingClientRect().bottom;
    return el.getBoundingClientRect().bottom - last;
  });
  await openShop('Red Star');
  await expect(card.getByTestId('shop-item')).toHaveCount(2);
  const tall = (await card.boundingBox())!.height;
  expect(await snug()).toBeLessThan(30);
  await openShop('Potbelly');
  await expect(card.getByTestId('shop-item')).toHaveCount(1);
  expect((await card.boundingBox())!.height).toBeLessThan(tall - 30);
  expect(await snug()).toBeLessThan(30);
  // The page is back where the map shows in full, and the card still ends at the bottom of the screen (the map takes up the room).
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = (await card.boundingBox())!;
  expect(Math.abs(box.y + box.height - 844)).toBeLessThan(12);
});

test('find something new lists local spots near him that are not on his lists', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.getByTestId('discover-toggle').click();
  await expect(page.getByTestId('discover-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('discover-busy')).toBeVisible(); // a big spinner on the map while it searches
  await expect(page.getByTestId('discover-busy')).toHaveCount(0);
  // Bari Foods is new; Red Star is already logged and Jimmy John's is a chain.
  await expect(page.getByTestId('discover-map-status')).toContainText('1 new');
  await expect(page.getByTestId('discover-status')).toContainText('1 local spot within 1 mi');
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
  await expect(page.getByTestId('discover-item')).toContainText('Bari Foods');
  // Tapping a spot expands it with more details.
  await page.getByTestId('discover-item').locator('.shop-row-body .muted').click();
  await expect(page.getByTestId('discover-details')).toContainText('1120 W Grand Ave');
  await page.getByTestId('discover-item').locator('.shop-row-body .muted').click();
  await expect(page.getByTestId('discover-details')).toHaveCount(0);
  await expect(page.locator('.new-pin')).toHaveCount(1);
  await expect(page.locator('path.discover-circle')).toHaveCount(1);
  // Only new places on the map: shops he's eaten at are hidden, and his want-to-try shop is outside 1 mi.
  await expect(page.locator('path.pin')).toHaveCount(0);
  await expect(page.getByTestId('discover-saved')).toHaveCount(0);
  await page.getByTestId('discover-pick').click();
  await expect(page.getByTestId('discover-focus')).toContainText('Bari Foods');
  // Signed out, the save button still shows but asks to sign in first.
  await page.getByTestId('discover-focus').getByTestId('discover-save').click();
  await expect(page.getByRole('alert')).toContainText('Sign in with Google first');
  // At 5 mi his want-to-try shop in Logan Square is inside the circle, so it joins the list and the map.
  await page.getByTestId('discover').getByRole('button', { name: '5 mi' }).click();
  await expect(page.getByTestId('discover-saved')).toHaveCount(1);
  await expect(page.getByTestId('discover-saved')).toContainText('Wish Deli');
  await expect(page.getByTestId('discover-status')).toContainText('plus 1 from your want-to-try list');
  await expect(page.locator('path.pin-wishlist')).toHaveCount(1);
  await expect(page.locator('path.pin:not(.pin-wishlist)')).toHaveCount(0);
  await expect(page.getByTestId('card')).toHaveCount(0); // its list replaces the sandwiches
  await page.getByTestId('mode-all').click();
  await expect(page.getByTestId('discover')).toHaveCount(0);
  await expect(page.getByTestId('card')).toHaveCount(4);
  await expect(page.locator('.new-pin')).toHaveCount(0);
  await expect(page.locator('path.pin')).toHaveCount(4);
});

test('Areas page (from Stats): pick an area to see its visits, want-to-trys and new spots', async ({ page }) => {
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByTestId('open-area-map').click();
  await expect(page.getByTestId('mode-detour')).toHaveCount(0); // no mode switch here, a way back instead
  await expect(page.getByPlaceholder(/Search sandwiches/)).toHaveCount(0); // the main list steps aside
  const pills = page.getByTestId('area-pills').getByRole('tab');
  await expect(pills.first()).toHaveText('Downers Grove'); // A–Z, first one selected
  await expect(pills.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('path.pin')).toHaveCount(1);
  await expect(page.getByTestId('card')).toHaveCount(1); // only Downers Grove's sandwich
  // West Town: his Red Star sandwiches, and Bari Foods as a new spot (Red Star and the chain are left out).
  await page.getByTestId('area-pills').getByRole('tab', { name: 'West Town' }).click();
  await expect(page.getByTestId('area-contents')).toContainText('West Town');
  await expect(page.getByTestId('area-contents').getByTestId('card')).toHaveCount(2);
  await expect(page.getByTestId('area-new')).toHaveCount(1);
  await expect(page.getByTestId('area-new')).toContainText('Bari Foods');
  await expect(page.locator('.new-pin')).toHaveCount(1);
  await expect(page.locator('path.area-outline')).toHaveCount(1); // the area is shaded
  // Logan Square has only a want-to-try shop.
  await page.getByTestId('area-pills').getByRole('tab', { name: 'Logan Square' }).click();
  await expect(page.getByTestId('area-wish')).toContainText('Wish Deli');
  // North to south puts Logan Square first.
  await page.getByRole('button', { name: 'N→S' }).click();
  await expect(pills.first()).toHaveText('Logan Square');
  await page.getByTestId('areas-back').click();
  await expect(page.getByRole('heading', { name: 'Stats' })).toBeVisible();
  // An area chip on Stats opens that area.
  await page.getByTestId('areas-card').locator('.areas-chips').getByRole('link', { name: /^West Town/ }).click();
  await expect(page.getByTestId('area-contents')).toContainText('West Town');
});

test('Areas mode shows on the map that new shops are loading', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(/\/api\/interpreter$/, async (route) => { await gate; await route.fallback(); });
  await page.goto('/#/areas/West%20Town');
  await expect(page.getByTestId('area-busy')).toBeVisible();
  await expect(page.getByTestId('area-map-status')).toContainText('Finding new shops in West Town');
  release();
  await expect(page.getByTestId('area-busy')).toHaveCount(0);
  await expect(page.getByTestId('area-map-status')).toContainText('1 new in West Town');
});

test('after moving the map, "Search this area" looks in the map view (New and Areas)', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  const drag = async () => {
    const box = (await page.getByTestId('map').boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 30, { steps: 5 });
    await page.mouse.up();
  };
  await page.getByTestId('discover-toggle').click();
  await expect(page.getByTestId('discover-status')).toContainText('within 1 mi');
  await expect(page.getByTestId('search-here')).toHaveCount(0);
  await drag();
  await page.getByTestId('search-here').click();
  await expect(page.getByTestId('search-here')).toHaveCount(0);
  await expect(page.getByTestId('discover-status')).toContainText('in this map view');
  await expect(page.getByTestId('discover-item').first()).toBeVisible();
  await page.getByTestId('back-to-circle').click();
  await expect(page.getByTestId('discover-status')).toContainText('within 1 mi');
  // Areas mode too.
  await page.goto('/#/areas/West%20Town');
  await expect(page.getByTestId('area-new')).toHaveCount(1);
  await page.waitForTimeout(500);
  await drag();
  await page.getByTestId('search-here').click();
  await expect(page.getByTestId('area-contents')).toContainText('New in this map view');
  await page.getByTestId('back-to-area').click();
  await expect(page.getByTestId('area-contents')).toContainText('New here');
});

test('area stats page: "Search this area" after moving the map', async ({ page }) => {
  await page.goto('/#/stats/area/West%20Town');
  await expect(page.getByTestId('other-shops')).toContainText('1 other local sandwich shop here');
  await page.waitForTimeout(500);
  const box = (await page.locator('.drill-map').boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 30, { steps: 5 });
  await page.mouse.up();
  await page.getByTestId('search-here').click();
  await expect(page.getByTestId('other-shops')).toContainText('in this map view');
  await page.getByTestId('back-to-area').click();
  await expect(page.getByTestId('other-shops')).toContainText('here');
});

test('shop and sandwich pages show how far away they are', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.68 });
  await page.goto('/#/shop/red-star');
  await page.reload(); // the app looks you up once when it opens
  await expect(page.getByTestId('shop-away')).toHaveText(/^0\.\d mi away$/);
  await page.goto('/#/s/rs-italian');
  await expect(page.getByTestId('sandwich-away')).toHaveText(/mi away$/);
});

test('a shop page leads with Google storefront photos and shows your sandwich photos underneath', async ({ page }) => {
  const data = { ok: true, ...fixture, visits: fixture.visits.map((v) => (v.visit_id === 'rs-italian-1' ? { ...v, photo_id: 'my-italian' } : v)) };
  const asked: string[] = [];
  await page.unroute(`${API}**`);
  await page.route(`${API}**`, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('action') === 'shopPhotos') {
      asked.push(url.searchParams.get('shop_id') ?? '');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, photos: [
        { id: 'front-1', by: 'Pat Q', by_uri: 'https://maps.google.com/contrib/1' }, { id: 'front-2', by: 'Pat Q', by_uri: '' }, { id: 'front-3', by: 'Sam', by_uri: '' }] }) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.goto('/#/shop/red-star');
  await page.reload(); // the hash change alone keeps the data already loaded
  const top = page.getByTestId('shop-photos');
  await expect(top.locator('img').first()).toHaveAttribute('src', /front-1/);
  await expect(top.locator('img')).toHaveCount(3);
  await expect(page.getByTestId('photo-credit')).toHaveText('Photos from Google by Pat Q, Sam');
  await expect(page.getByTestId('my-photos').locator('img')).toHaveAttribute('src', /my-italian/);
  await expect(page.getByTestId('my-photos')).toContainText('Italian');
  expect(asked).toContain('red-star');
});

test('a shop page falls back to your sandwich photos when Google has none', async ({ page }) => {
  const data = { ok: true, ...fixture, visits: fixture.visits.map((v) => (v.visit_id === 'rs-italian-1' ? { ...v, photo_id: 'my-italian' } : v)) };
  await page.unroute(`${API}**`);
  await page.route(`${API}**`, (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify(route.request().url().includes('shopPhotos') ? { ok: true, photos: [], enabled: false } : data) }));
  await page.goto('/#/shop/red-star');
  await page.reload(); // the hash change alone keeps the data already loaded
  await expect(page.getByTestId('shop-photos').locator('img').first()).toHaveAttribute('src', /my-italian/);
  await expect(page.getByTestId('my-photos')).toHaveCount(0);
});

test('on a wide screen the shop card stands clear of the mode switch and the page never scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 720 });
  await page.locator('path.pin').first().click({ force: true });
  const card = page.getByTestId('shop-card');
  await expect(card).toBeVisible();
  const modes = (await page.locator('.map-modes').boundingBox())!;
  expect((await card.boundingBox())!.y).toBeGreaterThan(modes.y + modes.height);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(720);
});

test('the sandwich page steps through the list it was opened from', async ({ page }) => {
  await page.goto('/');
  const cards = page.getByTestId('card');
  await expect(cards).toHaveCount(4);
  await cards.nth(1).click(); // the Club, 2nd by score
  await expect(page).toHaveURL(/#\/s\/jp-club$/);
  const steps = page.getByTestId('list-steps');
  await expect(steps).toContainText('Your ranking');
  await expect(steps).toContainText('2 of 4');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/#\/s\/rs-turkey$/);
  await expect(steps).toContainText('3 of 4');
  await page.getByTestId('step-prev').click();
  await page.getByTestId('step-prev').click();
  await expect(page).toHaveURL(/#\/s\/rs-italian$/);
  await expect(page.locator('[data-testid="list-steps"] .step-off')).toHaveCount(1); // nothing before #1

  // From a shop page, the arrows walk that shop's sandwiches.
  await page.goto('/#/shop/red-star');
  await page.getByTestId('card').first().click();
  await expect(steps).toContainText('Red Star');
  await expect(steps).toContainText('1 of 2');
  await steps.getByRole('link', { name: /Red Star/ }).click();
  await expect(page).toHaveURL(/#\/shop\/red-star$/);
});

test('the sandwich page shows where it sits in your ranking', async ({ page }) => {
  await page.goto('/#/s/rs-turkey');
  await expect(page.getByTestId('detail-rank')).toContainText('#4');
  await expect(page.getByTestId('detail-rank')).toContainText('of 5');
});

test('the latest visit sits right under the sandwich, older ones further down', async ({ page }) => {
  await page.goto('/#/s/jp-club');
  await expect(page.getByTestId('latest-visit')).toContainText('Latest visit');
  await expect(page.getByTestId('latest-visit')).toContainText('Visit 2 · Jan 5, 2024');
  await expect(page.getByRole('heading', { name: 'Earlier visits' })).toBeVisible();
});

test('the Stats area map shows it is loading, like the home map', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route(/\/api\/interpreter$/, async (route) => { await held; await route.fallback(); });
  await page.goto('/#/stats/area/West%20Town');
  await expect(page.getByTestId('drill-busy')).toBeVisible();
  release();
  await expect(page.getByTestId('drill-busy')).toHaveCount(0);
  await expect(page.getByTestId('area-map').locator('.pin-other')).toHaveCount(1);
});

test('the Rank chip puts the list back in score order', async ({ page }) => {
  await page.getByLabel('Sort by').selectOption('name');
  await page.getByLabel('Group by').selectOption('shop');
  await page.getByTestId('rank-chip').click();
  await expect(page.getByLabel('Sort by')).toHaveValue('score');
  await expect(page.getByLabel('Group by')).toHaveValue('none');
  await expect(page.getByTestId('rank-chip')).toHaveClass(/chip-on/);
});

test('on a phone, opening a shop card shows all of it with its dot still in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 }); // a short screen, like with Android's bars showing
  await page.locator('path.pin-wishlist').click();
  const card = page.getByTestId('shop-card');
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect(page.locator('path.pin-selected')).toBeInViewport();
  const box = (await card.boundingBox())!;
  expect((await page.locator('path.pin-selected').boundingBox())!.y).toBeLessThan(box.y);
  expect(Math.abs(box.y + box.height - 700)).toBeLessThan(12); // the card reaches the bottom of the screen
  expect((await page.getByRole('button', { name: 'Search', exact: true }).boundingBox())!.y).toBeGreaterThan(700); // the list stays below it
});

test('New mode has a search: typing narrows the spots, and a typed place moves the map there', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    const body = q === 'Ukrainian Village' ? [{ name: 'Ukrainian Village', lat: '41.899', lon: '-87.667', boundingbox: ['41.895', '41.903', '-87.687', '-87.667'] }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  // No shop is named like a neighborhood, so Enter falls through to the place.
  await page.route(/\/api\/interpreter$/, (route) => (decodeURIComponent(route.request().postData() ?? '').includes('(around:')
    ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"elements":[]}' }) : route.fallback()));
  await page.getByTestId('discover-toggle').click();
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
  const search = page.getByTestId('discover-search');
  await search.fill('bari');
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
  await search.fill('pizza');
  await expect(page.getByTestId('discover-item')).toHaveCount(0);
  await expect(page.getByTestId('discover-no-match')).toBeVisible();
  // A place name: Enter (with no matching spots) jumps the map there and searches it.
  await search.fill('Ukrainian Village');
  await search.press('Enter');
  await expect(page.getByTestId('discover-status')).toContainText('in Ukrainian Village');
  await expect(search).toHaveValue('');
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
  // Unknown places say so.
  await search.fill('Nowheresville');
  await page.getByTestId('discover-goto').click();
  await expect(page.getByTestId('discover')).toContainText("Couldn't find \"Nowheresville\"");
});

test('New mode finds a shop by name, points to his own shops, and reaches 10 mi', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.getByTestId('discover-toggle').click();
  await expect(page.getByTestId('discover').getByRole('button', { name: '10 mi' })).toBeVisible();
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
  // A name lookup, answered with a place that isn't sandwich-y (he asked for it by name, so it's kept).
  await page.route(/\/api\/interpreter$/, (route) => {
    const q = route.request().postData() ?? '';
    if (!decodeURIComponent(q).includes('"name"~"Serai"')) return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements: [
      { type: 'node', id: 9, lat: 41.92, lon: -87.7, tags: { name: 'Serai', amenity: 'restaurant', cuisine: 'malaysian' } },
    ] }) });
  });
  const search = page.getByTestId('discover-search');
  await search.fill('Serai');
  await page.getByTestId('discover-find-shop').click();
  await expect(page.getByTestId('discover-named-item')).toHaveCount(1);
  await expect(page.getByTestId('discover-named')).toContainText('Serai');
  await expect(page.getByTestId('discover-named-item').getByTestId('discover-save')).toBeVisible();
  // Typing one of his own shops links straight to its page.
  await search.fill('red st');
  await expect(page.getByTestId('discover-mine')).toContainText('Red Star');
});

test('signed-out visitors see a demo note they can hide', async ({ page }) => {
  const note = page.getByTestId('demo-banner');
  await expect(note).toContainText("You're looking at sample data");
  await page.getByRole('button', { name: 'Hide this note' }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('card').first()).toBeVisible();
  await expect(note).toHaveCount(0);
});

test('a first-time visitor gets a welcome that explains the app and the sample data, once', async ({ browser }) => {
  const page = await browser.newPage();
  await mockApi(page, undefined, { welcome: true });
  await page.goto('/');
  const welcome = page.getByTestId('welcome');
  await expect(welcome).toContainText('Log your sandwiches');
  await expect(welcome).toContainText('Rate and rank them');
  await expect(welcome).toContainText('Find new shops on the map');
  await expect(welcome).toContainText('sample data');
  await expect(welcome).toContainText('sign in with your Google account');
  await expect(welcome.getByTestId('google-button')).toHaveCount(0); // sign-in waits until they've seen the sample
  await page.getByRole('button', { name: 'See the sample sandwiches' }).click();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByTestId('card').first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('card').first()).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await page.close();
});

test('on a phone, a chip on the map points to the list below and scrolls to it', async ({ page }) => {
  const chip = page.getByTestId('list-peek');
  await expect(chip).toHaveText(/4 sandwiches in the list below/);
  await chip.click();
  await expect(chip).toHaveCount(0); // gone once the page has scrolled
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await expect(page.getByTestId('card').first()).toBeInViewport();
});

/** A fake OSRM: a route from the Loop to Logan Square, and each timed stop adding 3 minutes more than the last. */
async function mockOsrm(page: import('@playwright/test').Page, osrm: string[] = []) {
  let timed = 0;
  await page.route('https://router.project-osrm.org/**', (route) => {
    const url = new URL(route.request().url());
    osrm.push(url.pathname.split('/')[1]);
    if (url.pathname.startsWith('/route/')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 900, distance: 9000,
        geometry: { coordinates: [[-87.63, 41.88], [-87.67, 41.9], [-87.708, 41.923]] } }] }) });
    }
    // Each stop timed adds 3 minutes more than the one before it, across calls: 0, 3, 6...
    const n = url.searchParams.get('sources')!.split(';').length - 1;
    const first = timed;
    timed += n;
    const durations = [[900, ...Array(n).fill(300)], ...Array.from({ length: n }, (_, i) => [600 + 180 * (first + i), ...Array(n).fill(0)])];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', durations }) });
  });
}

const placesUrl = 'https://photon.komoot.io/**';
const branch = (id: number, name: string, city: string, lng: number, lat: number) => ({
  geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { osm_type: 'N', osm_id: id, name, housenumber: String(id), street: 'Main St', city, state: 'Illinois' },
});

test('Detour autocomplete routes using the exact same-name branches picked by touch and keyboard', async ({ page }) => {
  const requests: string[] = [];
  await mockOsrm(page);
  page.on('request', (req) => {
    if (/nominatim|\/route\/v1/.test(req.url())) requests.push(new URL(req.url()).pathname);
  });
  await page.route(placesUrl, (r) => r.fulfill({ json: { features: [
    branch(10, 'Market Deli', 'Chicago', -87.63, 41.88), branch(21, 'Market Deli', 'Oak Park', -87.78, 41.89),
  ] } }));
  await page.getByTestId('mode-detour').click();
  const start = page.getByRole('combobox', { name: 'Start' });
  const end = page.getByRole('combobox', { name: 'End' });
  await start.fill('Mark');
  const choices = page.getByRole('option');
  await expect(choices).toHaveCount(2);
  await expect(choices.first()).toContainText('10 Main St, Chicago');
  await choices.filter({ hasText: '21 Main St, Oak Park' }).tap();
  await expect(start).toHaveValue('Market Deli');
  await expect(choices).toHaveCount(0);
  await end.fill('Market');
  await expect(choices).toHaveCount(2);
  await end.press('ArrowDown');
  await expect(choices.first()).toHaveAttribute('aria-selected', 'true');
  await end.press('Enter');
  await expect(end).toHaveValue('Market Deli');
  await expect(page.getByTestId('detour-form')).toContainText('21 Main St, Oak Park');
  expect(requests).toEqual([]);
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-summary')).toBeVisible();
  expect(requests).toEqual(['/route/v1/driving/-87.780000,41.890000;-87.630000,41.880000']);
  await page.getByTestId('detour-summary').click();
  await page.getByRole('button', { name: 'Swap start and end' }).click();
  await expect.poll(() => requests[1]).toBe('/route/v1/driving/-87.630000,41.880000;-87.780000,41.890000');
});

test('Detour autocomplete ignores a slow search after an edit, dismisses on Escape and isolates the two fields', async ({ page }) => {
  const queries: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(placesUrl, async (r) => {
    const query = new URL(r.request().url()).searchParams.get('q')!;
    queries.push(query);
    if (query === 'old') await gate;
    const match = query === 'old' ? branch(77, 'Old Mill', 'Chicago', -87.65, 41.92) : branch(25, '', 'Evanston', -87.68, 42.05);
    await r.fulfill({ json: { features: [match] } });
  });
  await page.getByTestId('mode-detour').click();
  const start = page.getByTestId('detour-from');
  const end = page.getByTestId('detour-to');
  await start.fill('old');
  await expect.poll(() => queries).toEqual(['old']);
  await start.fill('25 M');
  await start.fill('25 Main');
  const option = page.getByRole('option');
  await expect(option).toContainText('25 Main St');
  release();
  await expect(option).toContainText('Evanston');
  await start.press('Escape');
  await expect(start).toHaveAttribute('aria-expanded', 'false');
  await start.press('ArrowDown');
  await expect(option).toContainText('Evanston');
  await end.fill('Wi');
  await expect(option).toContainText('Wish Deli');
  await end.press('Tab');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  expect(queries).toEqual(['old', '25 Main']);
});

test('Detour autocomplete keeps saved shops available on failure and swaps draft pins before Go', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const routes: string[] = [];
  await mockOsrm(page, routes);
  await page.route(placesUrl, (r) => r.fulfill({ status: 503 }));
  await page.getByTestId('mode-detour').click();
  const start = page.getByTestId('detour-from'), end = page.getByTestId('detour-to');
  await start.fill('West Tow');
  await expect(page.getByTestId('detour-form')).toContainText('unavailable');
  await page.getByRole('option').filter({ hasText: 'Red Star' }).tap();
  await end.fill('Wish');
  await page.getByRole('option').filter({ hasText: 'Wish Deli' }).tap();
  await page.getByRole('button', { name: 'Swap start and end' }).click();
  await expect(start).toHaveValue('Wish Deli');
  await expect(end).toHaveValue('Red Star');
  expect(routes).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-summary')).toContainText('Wish Deli → Red Star');
});

test('Detour autocomplete keeps the first choices above a short phone keyboard and clear of map controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 425 });
  // A late location error inserts a banner above the map while the menu is open.
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_, fail) => window.addEventListener('location-denied',
      () => fail?.({ code: 1 } as GeolocationPositionError), { once: true });
  });
  await page.route(placesUrl, (r) => r.fulfill({ json: { features:
    Array.from({ length: 7 }, (_, i) => branch(100 + i, 'Central Market', 'Evanston', -87.68, 42.05 + i * 0.01)),
  } }));
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Central');
  const choices = page.getByRole('option');
  await expect(choices).toHaveCount(7);
  await page.evaluate(() => window.dispatchEvent(new Event('location-denied')));
  await expect(page.getByText('Could not get your location.')).toBeVisible();
  await expect(choices.nth(1)).toBeInViewport({ ratio: 0.95, timeout: 1600 });
  await expect(page.locator('.detour-attribution')).toBeInViewport();
  await choices.nth(1).tap();
  await expect(page.getByTestId('detour-form')).toContainText('101 Main St');
});

test('Detour autocomplete permits manual Go while the keyboard is up and never reuses a cleared pin', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 425 });
  await mockOsrm(page);
  const routes: string[] = [];
  page.on('request', (req) => { if (req.url().includes('/route/v1/')) routes.push(new URL(req.url()).pathname); });
  await page.route('https://nominatim.openstreetmap.org/**', (r) =>
    r.fulfill({ json: [{ name: 'New address', lon: '-87.72', lat: '41.93' }] }));
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-from').fill('Red Star');
  const end = page.getByTestId('detour-to');
  await end.fill('Wish');
  await page.getByRole('option').tap();
  await page.getByRole('button', { name: 'Clear end' }).tap();
  await expect(end).toHaveValue('');
  await end.fill('112 Main St');
  await expect(page.getByTestId('detour-form')).toContainText('No matches');
  await page.getByTestId('detour-go').tap();
  await expect(page.getByTestId('detour-summary')).toContainText('Red Star → New address');
  expect(routes).toEqual(['/route/v1/driving/-87.672000,41.896000;-87.720000,41.930000']);
});

test('Detour autocomplete stays open when the previous route arrives during an edit', async ({ page }) => {
  await mockOsrm(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('https://router.project-osrm.org/route/**', async (r) => { await gate; await r.fallback(); });
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-from').fill('Red Star');
  const end = page.getByTestId('detour-to');
  await end.fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-busy')).toBeVisible();
  await end.fill('Pot');
  await expect(page.getByRole('option')).toContainText('Potbelly');
  release();
  await expect(page.locator('path.detour-route')).toHaveCount(1);
  await expect(end).toHaveValue('Pot', { timeout: 1200 });
  await page.getByRole('option').tap();
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-summary')).toContainText('Red Star → Potbelly');
});

test('Detour autocomplete keeps the highlighted saved result when map suggestions arrive', async ({ page }) => {
  const shops = Array.from({ length: 7 }, (_, i) => ({
    ...fixture.shops[0], shop_id: 'market-' + i, name: 'Market ' + i, address: String(i) + ' North St',
  }));
  await page.route(API + '**', (r) => r.fulfill({ json: { ok: true, ...fixture, shops: [...fixture.shops, ...shops] } }));
  await page.reload();
  await page.getByTestId('mode-detour').click();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(placesUrl, async (r) => {
    await gate;
    await r.fulfill({ json: { features: shops.map((_, i) => branch(100 + i, 'Market Foods', 'Evanston', -87.68, 42.05 + i * 0.01)) } });
  });
  const end = page.getByTestId('detour-to');
  await end.fill('Market');
  await end.press('ArrowUp');
  const active = page.getByRole('option', { selected: true });
  const name = await active.locator('b').innerText();
  release();
  await expect(page.getByRole('option').filter({ hasText: 'Market Foods' }).first()).toBeVisible();
  await expect(active).toContainText(name, { timeout: 1200 });
  await end.press('Enter');
  await expect(end).toHaveValue(name);
});

test('Detour: shops along a drive, with the minutes each adds', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  const osrm: string[] = [];
  await mockOsrm(page, osrm);
  // Hold the new-spot search: his own shops show first, while new spots are still loading.
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(/\/api\/interpreter$/, async (route) => { await gate; await route.fallback(); });
  await page.getByTestId('mode-detour').click();
  await expect(page.getByTestId('detour-list')).toContainText("Type where you're headed");
  await page.getByTestId('detour-to').fill('Wish Deli'); // one of his shops: no map search needed
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-news-loading')).toContainText('Finding new spots along the way');
  await expect(page.getByTestId('detour-map-status')).toContainText('Finding new spots along the way');
  await expect(page.getByTestId('detour-stop')).toHaveCount(2); // his own shops, already timed
  await expect(page.getByTestId('detour-busy')).toHaveCount(0);
  release();
  await expect(page.getByTestId('detour-news-loading')).toHaveCount(0);
  // 15 router minutes with no traffic, up to typical traffic (more at rush hour).
  await expect(page.getByTestId('detour-total')).toHaveText(/^15–2[2-6] min · 6 mi$/);
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  const stops = page.getByTestId('detour-stop');
  await expect(stops).toHaveCount(3); // Red Star, Potbelly and the new Bari Foods; not the end itself, far-off J.P. Graham's or the chain
  await expect(stops.first()).toContainText('+4'); // no extra driving, just the stop itself
  await expect(page.getByTestId('detour-list')).toContainText('Bari Foods');
  await expect(page.locator('path.detour-route')).toHaveCount(1);
  await expect(page.locator('.new-pin')).toHaveCount(1);
  // Tapping a dot shows its detour, with Add stop: a new place's popup, and his own shop's card.
  await page.locator('.new-pin').click();
  const popInfo = page.locator('.leaflet-popup').getByTestId('detour-popup-info');
  await expect(popInfo).toContainText(/\+\d+ min detour/);
  await expect(page.locator('.leaflet-popup').getByTestId('popup-add-stop')).toHaveAttribute('href', /waypoints=/);
  await stops.filter({ hasText: 'Red Star' }).locator('.detour-pick').click();
  const cardInfo = page.getByTestId('shop-card').getByTestId('detour-card-info');
  await expect(cardInfo).toContainText(/\+\d+ min detour/);
  await expect(cardInfo.getByRole('link', { name: 'Add stop' })).toHaveAttribute('href', /waypoints=/);
  // Then tapping a new spot in the list swaps the shop's card for that spot's popup.
  await stops.filter({ hasText: 'Bari Foods' }).locator('.detour-pick').click();
  await expect(page.getByTestId('shop-card')).toHaveCount(0);
  await expect(page.locator('.leaflet-popup')).toContainText('Bari Foods');
  expect(osrm).toEqual(['route', 'table', 'table']); // his shops first, then the new spots
  // A tighter limit filters without asking again.
  await page.getByTestId('detour-form').getByRole('button', { name: '10 min' }).click();
  await expect(stops).toHaveCount(2);
  // Along the route: start and end bracket the stops, each with its extra minutes.
  await page.getByRole('button', { name: 'Along route' }).click();
  await expect(page.locator('.detour-end').first()).toContainText('Start · My location');
  await expect(page.locator('.detour-end').last()).toContainText('End · Wish Deli');
  await expect(stops.first().locator('.detour-add')).toHaveAttribute('href', /waypoints=/);
  expect(osrm).toHaveLength(3);
  // Only this stretch: zoom the map in on part of the drive and keep just the stops there, same limit.
  await expect(page.getByTestId('detour-only-here')).toHaveCount(0);
  await page.getByRole('button', { name: 'Shortest' }).click();
  // Zoom in on the middle of the drive with the map's + button.
  await page.locator('.leaflet-control-zoom-in').click();
  await page.locator('.leaflet-control-zoom-in').click();
  await page.getByTestId('detour-only-here').click();
  await expect(page.getByTestId('detour-stretch')).toContainText('up to 10 min');
  expect(await stops.count()).toBeLessThanOrEqual(2);
  // With a stretch on, the map offers the full route back, and a new stretch once the map moves again.
  await expect(page.getByTestId('detour-only-here')).toHaveCount(0);
  await expect(page.getByTestId('detour-full-route')).toBeVisible();
  await page.locator('.leaflet-control-zoom-out').click();
  await expect(page.getByTestId('detour-only-here')).toBeVisible();
  await expect(page.getByTestId('detour-full-route')).toBeVisible();
  await page.getByTestId('detour-full-route').click();
  await expect(page.getByTestId('detour-stretch')).toHaveCount(0);
  await expect(page.getByTestId('detour-full-route')).toHaveCount(0);
  await expect(stops).toHaveCount(2);
  // The link in the list does the same.
  await page.locator('.leaflet-control-zoom-in').click();
  await page.getByTestId('detour-only-here').click();
  await page.getByTestId('detour-stretch-clear').click();
  await expect(stops).toHaveCount(2);
});

test('Detour: moving along the drive keeps the trip and its stretch; Go plans it again from here', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  const osrm: string[] = [];
  await mockOsrm(page, osrm);
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-stop')).toHaveCount(2);
  await page.waitForTimeout(800);
  await page.locator('.leaflet-control-zoom-in').click();
  await page.getByTestId('detour-only-here').click();
  await expect(page.getByTestId('detour-stretch')).toBeVisible();
  const asked = osrm.length;
  // A few hundred meters down the road: no new route, and the stretch stays.
  await context.setGeolocation({ latitude: 41.883, longitude: -87.634 });
  await page.getByRole('button', { name: /locate|my location/i }).first().click().catch(() => {});
  await page.waitForTimeout(1000);
  expect(osrm).toHaveLength(asked);
  await expect(page.getByTestId('detour-stretch')).toBeVisible();
  // Once planned, the start/end card is one line; Edit opens it, and Go with nothing changed plans it again.
  await expect(page.getByTestId('detour-to')).toHaveCount(0);
  await expect(page.getByTestId('detour-summary')).toContainText('My location → Wish Deli');
  await page.getByTestId('detour-summary').click();
  await page.getByTestId('detour-go').click();
  await expect.poll(() => osrm.length).toBeGreaterThan(asked);
  // A phone browser reloading the page (after a visit to a shop's website) comes back to the same trip and stretch,
  // and a new stretch can be picked.
  await page.reload();
  await expect(page.getByTestId('mode-detour')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('detour-stretch')).toBeVisible();
  await expect(page.locator('path.detour-route')).toHaveCount(1);
  await page.waitForTimeout(800);
  await page.locator('.leaflet-control-zoom-out').click();
  await expect(page.getByTestId('detour-only-here')).toBeVisible();
});

test('Detour: a failed new-spot search says so plainly, and Retry brings them in', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  await mockOsrm(page);
  let down = true;
  await page.route(/\/api\/interpreter$/, (route) => (down ? route.fulfill({ status: 504, body: 'timeout' }) : route.fallback()));
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-news-failed')).toContainText("New spots didn't load");
  await expect(page.getByTestId('detour-map-status')).toContainText("New spots didn't load");
  await expect(page.getByTestId('detour-stop')).toHaveCount(2); // only his own shops
  down = false;
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  await page.getByTestId('detour-news-failed').getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('detour-news-failed')).toHaveCount(0);
  await expect(page.getByTestId('detour-stop')).toHaveCount(3);
});

test('Detour: a shop that will be closed when you get there says so and goes last', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  await mockOsrm(page);
  await page.route(/\/api\/interpreter$/, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ elements: [
    { type: 'node', id: 1, lat: 41.9, lon: -87.66, tags: { name: 'Bari Foods', shop: 'deli', opening_hours: 'Mo-Su 03:00-03:01' } },
    { type: 'node', id: 2, lat: 41.896, lon: -87.672, tags: { name: 'Red Star', shop: 'deli', opening_hours: '24/7' } },
  ] }) }));
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  const stops = page.getByTestId('detour-stop');
  await expect(stops).toHaveCount(3);
  await expect(stops.last()).toContainText('Bari Foods');
  await expect(stops.last().getByTestId('detour-closed')).toContainText("Closed when you'd get there");
  await expect(page.getByTestId('detour-closed')).toHaveCount(1); // Red Star is open (its hours come from its OpenStreetMap listing)
  // The count shows in the heading, its pin is dimmed, and a stop with no hours listed says so.
  await expect(page.getByTestId('detour-closed-count')).toHaveText("1 closed when you'd get there");
  await expect(page.locator('.new-pin.pin-closed')).toHaveCount(1);
  await expect(stops.filter({ hasText: 'Potbelly' }).getByTestId('detour-hours-unknown')).toBeVisible();
});

test('each of your photos on a shop page shows its visit, and opens the sandwich at that visit', async ({ page }) => {
  // Two Italian visits with photos (a repeat) and a Turkey with none.
  const visits = [
    ...fixture.visits.map((v) => (v.visit_id === 'rs-italian-1' ? { ...v, photo_id: 'it-first' } : v)),
    visit({ visit_id: 'rs-italian-2', sandwich_id: 'rs-italian', overall: 8, date: '2024-05-14', date_quality: 'exact', photo_id: 'it-second', source_order: 7 }),
  ];
  await page.unroute(`${API}**`);
  await page.route(`${API}**`, (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify(route.request().url().includes('shopPhotos') ? { ok: true, photos: [], enabled: false } : { ok: true, ...fixture, visits }) }));
  await page.goto('/#/shop/red-star');
  await page.reload();
  const tiles = page.getByTestId('shop-photos').locator('a');
  await expect(tiles).toHaveCount(2);
  // Newest first, each stamped with its own visit's date.
  await expect(tiles.nth(0).getByTestId('photo-stamp')).toHaveText(/May 14, 2024/);
  await expect(tiles.nth(1).getByTestId('photo-stamp')).toHaveText(/Mar 1, 2022/);
  await tiles.nth(1).click();
  await expect(page).toHaveURL(/#\/s\/rs-italian\?visit=rs-italian-1$/);
  await expect(page.locator('[data-testid=visit][data-focused]')).toContainText('Mar 1, 2022');
  await expect(page.locator('[data-testid=visit][data-focused]')).toBeInViewport();
});

test('Detour starts discovery during saved-shop timing and reopens a completed trip without more calls', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  const osrm: string[] = [];
  await mockOsrm(page, osrm);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let timing = false, searching = false;
  await page.route('https://router.project-osrm.org/table/**', async (route) => {
    timing = true;
    await gate;
    await route.fallback();
  });
  await page.route(/\/api\/interpreter$/, (route) => { searching = true; return route.fallback(); });
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  try {
    await expect.poll(() => timing && searching).toBe(true);
  } finally {
    release();
  }
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  await expect(page.getByTestId('detour-stop')).toHaveCount(3);
  await page.getByTestId('mode-all').click();
  await expect(page.getByTestId('detour-list')).toHaveCount(0);
  await page.getByTestId('mode-detour').click();
  await expect(page.getByTestId('detour-stop')).toHaveCount(3);
  expect(osrm).toEqual(['route', 'table', 'table']);
  await page.getByTestId('detour-summary').click();
  await page.getByTestId('detour-go').click();
  await expect.poll(() => osrm.filter((s) => s === 'route').length).toBe(2);
});

test('Detour does not plan an intermediate trip when editing both addresses', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  const osrm: string[] = [];
  await mockOsrm(page, osrm);
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-stop')).toHaveCount(2);
  await page.getByTestId('detour-summary').click();
  await page.getByTestId('detour-from').fill('Red Star');
  await page.getByTestId('detour-to').fill('No Such Address');
  await page.getByTestId('detour-go').click();
  await expect(page.getByRole('alert')).toContainText("Couldn't find");
  await page.getByTestId('detour-to').fill('Potbelly');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-summary')).toContainText('Red Star → Potbelly');
  expect(osrm.filter((s) => s === 'route')).toHaveLength(2);
});

for (const failPreview of [false, true]) {
  test(failPreview ? 'Detour completes despite an early timing failure' :
    'Detour shows timed new stops while a slow provider is pending and only times additions', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
    await mockOsrm(page);
    const batchSizes: number[] = [];
    await page.route('https://router.project-osrm.org/table/**', (route) => {
      batchSizes.push(new URL(route.request().url()).searchParams.get('sources')!.split(';').length - 1);
      if (failPreview && batchSizes.length === 2) return route.fulfill({ status: 503, body: '' });
      return route.fallback();
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${API}?action=places&**`, async (route) => {
      await gate;
      return route.fulfill({ json: { ok: true, places: [
        { id: 'g1', name: 'Market Deli', type: 'deli', lat: 41.911, lng: -87.682 },
        { id: 'g2', name: 'Bari Foods', type: 'deli', lat: 41.9001, lng: -87.6601 },
      ] } });
    });
    await page.getByTestId('mode-detour').click();
    await page.getByTestId('detour-to').fill('Wish Deli');
    await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
    await page.getByTestId('detour-go').click();
    const stops = page.getByTestId('detour-stop');
    try {
      if (failPreview) await expect.poll(() => batchSizes.length).toBe(2);
      else await expect(stops.filter({ hasText: 'Bari Foods' })).toHaveCount(1);
      await expect(page.getByTestId('detour-news-loading')).toBeVisible();
    } finally { release(); }
    await expect(stops).toHaveCount(4);
    await expect(stops.filter({ hasText: 'Bari Foods' })).toHaveCount(1);
    await expect(stops.filter({ hasText: 'Market Deli' })).toHaveCount(1);
    await expect(page.getByTestId('detour-news-loading')).toHaveCount(0);
    expect(batchSizes).toEqual(failPreview ? [2, 1, 2] : [2, 1, 1]);
  });
}

test('Detour checks again on reopen after one provider failed', async ({ page, context }) => {
  // Outside rush hour the last mock stop fits the 30-minute filter on the second trip.
  await page.clock.setFixedTime(new Date(2026, 11, 28, 12));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  await mockOsrm(page);
  let down = true;
  await page.route(/\/api\/interpreter$/, (route) => down ? route.fulfill({ status: 504, body: '' }) : route.fallback());
  await page.route(`${API}?action=places&**`, (route) => route.fulfill({ json: { ok: true, places: [
    { id: 'one', name: 'Market Deli', type: 'deli', lat: 41.911, lng: -87.682 },
  ] } }));
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-list')).toContainText('Market Deli');
  await page.getByTestId('mode-all').click();
  await expect(page.getByTestId('detour-list')).toHaveCount(0);
  down = false;
  await page.getByTestId('mode-detour').click();
  await expect(page.getByTestId('detour-list')).toContainText('Bari Foods');
});

test('Detour refreshes its stops when the current shop data replaces a cached list', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  await mockOsrm(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`${API}?action=all`, async (route) => {
    await gate;
    const shops = fixture.shops.map((s) => s.shop_id === 'red-star' ? { ...s, name: 'Updated Deli' } : s);
    return route.fulfill({ json: { ok: true, ...fixture, shops } });
  });
  await page.reload();
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-form').getByRole('button', { name: '30 min' }).click();
  await page.getByTestId('detour-go').click();
  try {
    await expect(page.getByTestId('detour-list')).toContainText('Red Star');
  } finally { release(); }
  await expect(page.getByTestId('detour-list')).toContainText('Updated Deli');
});
