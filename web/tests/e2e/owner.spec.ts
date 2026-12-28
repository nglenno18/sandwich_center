import { expect, test, type Page } from '@playwright/test';
import { fixture, sandwich, visit } from '../../src/domain/fixtures';
import { PHOTO_REPAIRS } from '../../src/domain/photoFix';
import { API, mockApi } from './helpers';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `h.${b64({ email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;

async function signedIn(page: Page, onPost: (body: Record<string, unknown>) => unknown, data: unknown = fixture) {
  await mockApi(page);
  await page.route(`${API}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(onPost(body)) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...(data as object) }) });
  });
  await page.addInitScript((tok) => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ token: tok, email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
  }, TOKEN);
}

test('owner logs a new sandwich with a photo (R28)', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'uploadPhoto') return { ok: true, photo_id: 'new-photo' };
    if (body.action === 'saveVisit') return { ok: true, shop_id: 'red-star', sandwich_id: 'rs-italian', visit_id: 'rs-italian-2' };
    return { ok: true, email: 'owner@example.com' };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await expect(page.getByRole('link', { name: 'New order' })).toBeVisible();
  await expect(page.getByTestId('demo-banner')).toHaveCount(0); // the demo note is for visitors only
  await page.getByRole('link', { name: 'New order' }).click();
  await expect(page.getByTestId('visit-form')).toBeVisible();
  await page.getByLabel('Shop', { exact: true }).selectOption('red-star');
  await page.getByLabel('Sandwich', { exact: true }).selectOption('rs-italian');
  await expect(page.getByLabel('Sandwich name')).toHaveValue('Italian');
  await page.getByTestId('overall-8').click();
  await page.getByTestId('overall-half').click(); // 8 → 8.5
  await expect(page.getByTestId('overall-half')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('overall-8')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('bread-5').click();
  await page.getByLabel('Price').fill('13.5');
  await page.getByLabel('Add a note').fill('Crusty as ever');
  await page.getByLabel('Photo').setInputFiles({ name: 'p.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await page.getByRole('button', { name: 'Save sandwich' }).click();
  await expect(page).toHaveURL(/#\/s\/rs-italian$/);
  const upload = posts.find((p) => p.action === 'uploadPhoto') as { idToken: string; data: { mime_type: string } };
  expect(upload.idToken).toBe(TOKEN);
  expect(upload.data.mime_type).toBe('image/jpeg');
  const save = posts.find((p) => p.action === 'saveVisit') as { data: { shop_id: string; sandwich: Record<string, unknown>; visit: Record<string, unknown> } };
  expect(save.data.shop_id).toBe('red-star');
  expect(save.data.sandwich.sandwich_id).toBe('rs-italian');
  expect(save.data.visit).toMatchObject({ overall: 8.5, bread_score: 5, price: 13.5, notes: 'Crusty as ever', photo_id: 'new-photo', score_status: 'confirmed' });
  expect(save.data.visit.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('owner adds a new bread value from the form (R12)', async ({ page }) => {
  let save: { data: { sandwich: Record<string, unknown>; new_shop: Record<string, unknown> } } | undefined;
  await signedIn(page, (body) => {
    if (body.action === 'geocode') return { ok: true, lat: 41.9, lng: -87.7, formatted_address: '1 Main St, Chicago, IL', neighborhood: 'Logan Square', locality: 'Chicago' };
    if (body.action === 'saveVisit') { save = body as never; return { ok: true, shop_id: 'x', sandwich_id: 'rs-italian', visit_id: 'v' }; }
    return { ok: true, email: 'owner@example.com' };
  });
  await page.goto('/#/add');
  await page.getByRole('radio', { name: 'New shop' }).click();
  await page.getByLabel('Shop name').fill('New Deli');
  await page.getByLabel('Address or cross streets').fill('1 Main');
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByRole('status')).toContainText('Found it');
  await page.getByLabel('Sandwich name').fill('Rye Club');
  await page.getByLabel('Bread', { exact: true }).selectOption('__new__');
  await page.getByLabel('Bread', { exact: true }).fill('Rye');
  await page.getByRole('button', { name: 'Save sandwich' }).click();
  await expect(page).toHaveURL(/#\/s\//);
  expect(save!.data.sandwich.bread).toBe('Rye');
  expect(save!.data.new_shop).toMatchObject({ name: 'New Deli', lat: 41.9, geography: 'Logan Square', area_type: 'chicago' });
});

test('owner sees edit controls and the review queue', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => { posts.push(body); return { ok: true, email: 'owner@example.com', shop_id: 'x' }; });
  await page.goto('/#/s/rs-turkey');
  await expect(page.getByText('Edit visit')).toBeVisible();
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('link', { name: 'Review' }).click();
  await expect(page.getByTestId('draft').first()).toBeVisible();
  await page.getByTestId('draft').filter({ hasText: 'Turkey' }).getByRole('button', { name: 'Confirm' }).click();
  await expect.poll(() => posts.find((p) => p.action === 'saveVisit')).toMatchObject({ data: { visit: { visit_id: 'rs-turkey-1', score_status: 'confirmed' } } });
});

test('owner adds a wishlist shop (R31)', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => { posts.push(body); return { ok: true, email: 'owner@example.com', shop_id: 'new' }; });
  await page.goto('/#/wishlist');
  await page.getByRole('button', { name: 'Add a shop' }).click();
  await page.getByLabel('Shop name').fill('Vinnie’s');
  await page.getByLabel('Why (optional)').fill('giardiniera');
  await page.getByRole('button', { name: 'Add to list' }).click();
  await expect.poll(() => posts.find((p) => p.action === 'saveShop')).toMatchObject({ data: { name: 'Vinnie’s', status: 'wishlist', wishlist_note: 'giardiniera' } });
});

test('owner saves a new nearby spot to want-to-try, with its area from the address lookup', async ({ page, context }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'geocode') return { ok: true, lat: 41.9001, lng: -87.6601, formatted_address: '1120 W Grand Ave, Chicago, IL', neighborhood: 'West Town', locality: 'Chicago' };
    if (body.action === 'saveShop') return { ok: true, shop_id: 'bari-foods' };
    return { ok: true, email: 'owner@example.com' };
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.goto('/');
  await page.getByTestId('discover-toggle').click();
  await page.getByTestId('discover-item').getByTestId('discover-save').click();
  await expect.poll(() => posts.find((p) => p.action === 'saveShop')).toMatchObject({
    data: { name: 'Bari Foods', status: 'wishlist', chain: 'local', lat: 41.9, lng: -87.66, address: '1120 W Grand Ave', geography: 'West Town', area_type: 'chicago' },
  });
  expect(posts.find((p) => p.action === 'geocode')).toMatchObject({ data: { query: '41.9,-87.66' } });
  // It stays in the list, now marked as a want-to-try.
  await expect(page.getByTestId('discover-saved')).toContainText('Bari Foods');
  await expect(page.getByTestId('discover-saved').getByTestId('discover-wish-tag')).toBeVisible();
});

test('owner flags a chain, which hides it at once, and reviews flags from others', async ({ page, context }) => {
  const posts: Record<string, unknown>[] = [];
  let approved: string[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'flagChain') { approved = ['Bari Foods']; return { ok: true, status: 'approved' }; }
    if (body.action === 'chains') return { ok: true, chains: [
      { chain_id: 'mr submarine', name: 'Mr. Submarine', status: 'pending', flagged_by: 'friend@example.com', flagged_at: '2026-12-18' },
      { chain_id: 'bari foods', name: 'Bari Foods', status: 'approved', flagged_by: 'owner@example.com', flagged_at: '2026-12-18' },
    ] };
    if (body.action === 'reviewChain') {
      if (body.data && (body.data as { chain_id: string }).chain_id === 'bari foods') approved = [];
      return { ok: true, status: (body.data as { approve: boolean }).approve ? 'approved' : 'rejected' };
    }
    return { ok: true, email: 'owner@example.com' };
  });
  await page.route(/action=chains$/, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, chains: approved }) }));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.goto('/');
  await page.getByTestId('discover-toggle').click();
  await page.getByTestId('discover-item').locator('.shop-row-body .muted').click();
  await page.getByTestId('discover-details').getByTestId('flag-chain').click();
  await expect(page.getByTestId('chain-note')).toHaveText('Bari Foods is hidden as a chain.');
  await expect(page.getByTestId('discover-item')).toHaveCount(0);
  expect(posts.find((p) => p.action === 'flagChain')).toMatchObject({ data: { name: 'Bari Foods' } });
  // His review list: someone else's flag to decide on, and the chains he hides.
  await page.getByTestId('chain-review').locator('summary').click();
  await expect(page.getByTestId('chain-pending')).toContainText('Mr. Submarine');
  await expect(page.getByTestId('chain-pending')).toContainText('friend@example.com');
  await page.getByTestId('chain-approve').click();
  await expect.poll(() => posts.find((p) => p.action === 'reviewChain')).toMatchObject({ data: { chain_id: 'mr submarine', approve: true } });
  await expect(page.getByTestId('chain-hidden')).toHaveCount(2);
  await page.getByTestId('chain-hidden').filter({ hasText: 'Bari Foods' }).getByTestId('chain-unhide').click();
  await expect(page.getByTestId('discover-item')).toHaveCount(1);
});

test('in Detour, "Chain?" and "No sandwiches here?" on a new spot hide it from the trip', async ({ page, context }) => {
  const posts: Record<string, unknown>[] = [];
  let hidden: string[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'flagChain') { hidden = ['Bari Foods']; return { ok: true, status: 'approved' }; }
    return { ok: true, email: 'owner@example.com' };
  });
  await page.route(/action=chains$/, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, chains: hidden }) }));
  await page.route('https://router.project-osrm.org/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/route/')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ duration: 900, distance: 9000,
        geometry: { coordinates: [[-87.63, 41.88], [-87.67, 41.9], [-87.708, 41.923]] } }] }) });
    }
    const n = url.searchParams.get('sources')!.split(';').length - 1;
    const durations = [[900, ...Array(n).fill(300)], ...Array.from({ length: n }, () => [600, ...Array(n).fill(0)])];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', durations }) });
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  await page.goto('/');
  await page.getByTestId('mode-detour').click();
  await page.getByTestId('detour-to').fill('Wish Deli');
  await page.getByTestId('detour-go').click();
  await expect(page.getByTestId('detour-list')).toContainText('Bari Foods');
  await page.locator('.new-pin').click();
  await expect(page.locator('.leaflet-popup').getByTestId('popup-chain')).toBeVisible();
  await page.locator('.leaflet-popup').getByTestId('popup-no-sandwiches').click();
  await expect(page.getByTestId('detour-list')).not.toContainText('Bari Foods');
  expect(posts.find((p) => p.action === 'flagChain')).toMatchObject({ data: { name: 'Bari Foods' } });
});

test('owner edits sandwich details and adds a photo to a visit', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'uploadPhoto') return { ok: true, photo_id: 'club-photo' };
    if (body.action === 'saveVisit') return { ok: true, shop_id: 'red-star', sandwich_id: 'jp-club', visit_id: 'jp-club-2' };
    return { ok: true, email: 'owner@example.com' };
  });
  await page.goto('/#/s/jp-club');
  await page.getByRole('link', { name: 'Edit sandwich or add a photo' }).click();
  await expect(page.getByTestId('sandwich-form')).toBeVisible();
  await expect(page.getByLabel('Sandwich name')).toHaveValue('Club');
  await page.getByLabel('Sandwich name').fill('Turkey Club');
  await page.getByLabel('Shop', { exact: true }).selectOption('red-star');
  await page.getByLabel('Menu description').fill('Turkey, bacon, lettuce, tomato');
  await page.getByLabel('Add a comparison').selectOption('pb-wreck');
  await page.getByRole('button', { name: 'Remove Red Star · Turkey' }).click();
  await page.getByLabel('Which visit').selectOption('jp-club-1');
  await page.getByLabel('Photo').setInputFiles({ name: 'p.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.getByAltText('New photo')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/#\/s\/jp-club$/);
  const save = posts.find((p) => p.action === 'saveVisit') as { data: { shop_id: string; sandwich: Record<string, unknown>; visit: Record<string, unknown> } };
  expect(save.data.shop_id).toBe('red-star');
  expect(save.data.visit).toEqual({ visit_id: 'jp-club-1', photo_id: 'club-photo' });
  expect(posts.findIndex((p) => p.action === 'uploadPhoto')).toBeLessThan(posts.findIndex((p) => p.action === 'saveVisit'));
  expect(save.data.sandwich).toMatchObject({ sandwich_id: 'jp-club', shop_id: 'red-star', name: 'Turkey Club', description: 'Turkey, bacon, lettuce, tomato', compare_to: ['pb-wreck'] });
});

test('owner edits a shop from its page', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => { posts.push(body); return { ok: true, email: 'owner@example.com', shop_id: 'red-star' }; });
  await page.goto('/#/shop/red-star');
  await expect(page.getByTestId('act-log')).toHaveAttribute('href', '#/add?shop=red-star');
  await page.getByTestId('act-edit').click();
  await page.getByLabel('Neighborhood or suburb').fill('Ukrainian Village');
  await page.getByRole('button', { name: 'Save shop' }).click();
  await expect.poll(() => posts.find((p) => p.action === 'saveShop')).toMatchObject({ data: { shop_id: 'red-star', name: 'Red Star', geography: 'Ukrainian Village' } });
});

test('owner adds a new spot to want-to-try straight from its pin on the New map', async ({ page, context }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'geocode') return { ok: true, lat: 41.9001, lng: -87.6601, formatted_address: '1120 W Grand Ave, Chicago, IL', neighborhood: 'West Town', locality: 'Chicago' };
    if (body.action === 'saveShop') return { ok: true, shop_id: 'bari-foods' };
    return { ok: true, email: 'owner@example.com' };
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.goto('/');
  await page.getByTestId('discover-toggle').click();
  await page.locator('.new-pin').first().click();
  await expect(page.locator('.leaflet-popup')).toContainText('Bari Foods');
  await page.locator('.leaflet-popup').getByTestId('popup-save').click();
  await expect.poll(() => posts.find((p) => p.action === 'saveShop')).toMatchObject({ data: { name: 'Bari Foods', status: 'wishlist' } });
});

test('owner finishes moving imported photos, uploading the ones that were dropped', async ({ page }) => {
  const sid = (id: string) => id.replace(/-1$/, '');
  const data = {
    ...fixture,
    sandwiches: [...fixture.sandwiches, ...PHOTO_REPAIRS.map((r) => sandwich({ sandwich_id: sid(r.visit), shop_id: 'red-star' }))],
    visits: [...fixture.visits, ...PHOTO_REPAIRS.map((r) => visit({ visit_id: r.visit, sandwich_id: sid(r.visit), photo_id: r.was }))],
  };
  const posts: { action: string; data: { visit: { visit_id: string; photo_id: string } } }[] = [];
  let uploads = 0;
  await signedIn(page, (body) => {
    posts.push(body as never);
    if (body.action === 'uploadPhoto') return { ok: true, photo_id: `uploaded-${++uploads}` };
    return { ok: true, email: 'owner@example.com', shop_id: 'red-star', sandwich_id: 'x', visit_id: 'x' };
  }, data);
  await page.goto('/#/review');
  await expect(page.getByTestId('photo-fix')).toContainText('Photos still to fix (19)');
  await page.getByTestId('photo-fix-apply').click();
  await expect.poll(() => posts.filter((p) => p.action === 'saveVisit').length).toBe(19);
  expect(uploads).toBe(4);
  const saved = new Map(posts.filter((p) => p.action === 'saveVisit').map((p) => [p.data.visit.visit_id, p.data.visit.photo_id]));
  expect(saved.get('doms-fresh-market-primos-turkey-1')).toBe('1XY4zPAeanLCgT70KNKXQPmz1WkdXStzW');
  expect(saved.get('red-star-deli-1')).toMatch(/^uploaded-/);
});

test('owner adds a new spot to want-to-try from the Areas list', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'geocode') return { ok: true, lat: 41.9001, lng: -87.6601, formatted_address: '1120 W Grand Ave, Chicago, IL', neighborhood: 'West Town', locality: 'Chicago' };
    if (body.action === 'saveShop') return { ok: true, shop_id: 'bari-foods' };
    return { ok: true, email: 'owner@example.com' };
  });
  await page.goto('/#/areas/West%20Town');
  await page.getByTestId('area-new').getByTestId('area-save').click();
  await expect.poll(() => posts.find((p) => p.action === 'saveShop')).toMatchObject({ data: { name: 'Bari Foods', status: 'wishlist' } });
});

type ScorePost = { action: string; data: { scores: { visit_id: string; overall: number }[]; order: string[] } };
const ids = (page: Page) => page.getByTestId('rank-row').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.rankId));
const withScores = (scores: Record<string, number>) => ({
  ...fixture, visits: fixture.visits.map((v) => (v.visit_id in scores ? { ...v, overall: scores[v.visit_id] } : v)),
});

test('owner drags a sandwich next to a different score and picks its new score', async ({ page }) => {
  const posts: ScorePost[] = [];
  await signedIn(page, (body) => { posts.push(body as never); return { ok: true, email: 'owner@example.com', saved: 1 }; });
  await page.goto('/');
  await expect(page.getByTestId('rank-hint')).toContainText('you pick its score');
  const rows = page.getByTestId('rank-row');
  await expect(rows).toHaveCount(4); // homemade ones are filtered out, but keep their place in the full order
  expect(await ids(page)).toEqual(['rs-italian', 'jp-club', 'rs-turkey', 'pb-wreck']);

  // Drag the Wreck (5, last) up between the Italian (9) and the Club (8).
  const handle = rows.nth(3).getByTestId('rank-handle');
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  const to = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await expect(page.locator('.rank-dragging')).toHaveCount(1);
  await page.mouse.move(from.x + from.width / 2, to.y + 10, { steps: 12 });
  await page.mouse.up();

  const ask = page.getByTestId('score-choice');
  await expect(ask).toContainText('between a 9 and an 8');
  await expect(ask.locator('.score-option')).toHaveText([/^9a 9, just under Red Star Italian$/, /^8\.5an 8\.5$/, /^8an 8, just over J\.P\. Graham's Club$/]);
  await ask.getByTestId('score-option-8.5').click();
  await expect(ask).toHaveCount(0);
  await expect.poll(() => ids(page)).toEqual(['rs-italian', 'pb-wreck', 'jp-club', 'rs-turkey']);
  await expect.poll(() => posts.find((p) => p.action === 'saveScores')?.data).toEqual({
    scores: [{ visit_id: 'pb-wreck-1', overall: 8.5 }], order: ['rs-italian', 'pb-wreck', 'jp-club', 'home-blt', 'rs-turkey'],
  });
  await expect(rows.nth(1).locator('.score')).toHaveText('8.5');
  await expect(rows.nth(1).getByTestId('move-badge')).toHaveText('#4 → #2 ▲2');

  // Arrow down: now between the Club (8) and the hidden homemade BLT (7). He drops it to 8, under the Club.
  await rows.nth(1).getByTestId('rank-handle').press('ArrowDown');
  await expect(ask).toContainText('Pick its new score');
  await ask.getByTestId('score-option-8').click();
  await expect.poll(() => ids(page)).toEqual(['rs-italian', 'jp-club', 'pb-wreck', 'rs-turkey']);
  await expect.poll(() => posts.at(-1)?.data.scores).toEqual([{ visit_id: 'pb-wreck-1', overall: 8 }]);
  await expect(rows.nth(2).getByTestId('move-badge')).toHaveText('#4 → #3 ▲1');

  // Back up next to the Club: "keep at 8 or bump?" Cancel leaves everything as it was.
  const before = posts.length;
  await rows.nth(2).getByTestId('rank-handle').press('ArrowUp');
  await expect(ask).toContainText('Keep at 8 or bump it?');
  await page.getByTestId('score-cancel').click();
  await expect(ask).toHaveCount(0);
  expect(await ids(page)).toEqual(['rs-italian', 'jp-club', 'pb-wreck', 'rs-turkey']);
  expect(posts.length).toBe(before);
});

test('inside one score, dragging just reorders', async ({ page }) => {
  const posts: ScorePost[] = [];
  await signedIn(page, (body) => { posts.push(body as never); return { ok: true, email: 'owner@example.com' }; },
    withScores({ 'jp-club-2': 9, 'rs-turkey-1': 9 }));
  await page.goto('/');
  await expect.poll(() => ids(page)).toEqual(['jp-club', 'rs-italian', 'rs-turkey', 'pb-wreck']);
  await page.getByTestId('rank-row').nth(0).getByTestId('rank-handle').press('ArrowDown');
  await expect.poll(() => ids(page)).toEqual(['rs-italian', 'jp-club', 'rs-turkey', 'pb-wreck']);
  await expect(page.getByTestId('score-choice')).toHaveCount(0);
  await expect.poll(() => posts.find((p) => p.action === 'saveScores')?.data).toEqual({
    scores: [], order: ['rs-italian', 'jp-club', 'rs-turkey', 'home-blt', 'pb-wreck'],
  });
});

test('a new score and order stay on this device when the Sheet cannot take them yet', async ({ page }) => {
  await signedIn(page, (body) => (body.action === 'saveScores' ? { ok: false, error: 'unknown action: saveScores' } : { ok: true, email: 'owner@example.com' }));
  await page.goto('/');
  const rows = page.getByTestId('rank-row');
  await rows.nth(3).getByTestId('rank-handle').press('ArrowUp');
  await page.getByTestId('score-option-6.5').click();
  await expect(page.getByRole('status')).toContainText('this device only');
  await expect(page.getByTestId('move-badge')).toHaveText('#4 → #3 ▲1');
  await page.reload();
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId('move-badge')).toHaveCount(0);
  await expect.poll(() => ids(page)).toEqual(['rs-italian', 'jp-club', 'pb-wreck', 'rs-turkey']);
  await expect(rows.nth(2).locator('.score')).toHaveText('6.5');
});

test('in-between scores from before move to half points once, keeping the order', async ({ page }) => {
  const posts: ScorePost[] = [];
  await signedIn(page, (body) => { posts.push(body as never); return { ok: true, email: 'owner@example.com' }; },
    withScores({ 'pb-wreck-1': 8.4, 'rs-turkey-1': 8.05 }));
  await page.goto('/');
  await expect.poll(() => posts.filter((p) => p.action === 'saveScores').map((p) => p.data)).toEqual([{
    scores: [{ visit_id: 'rs-turkey-1', overall: 8 }, { visit_id: 'pb-wreck-1', overall: 8.5 }].sort((a, b) => (a.visit_id < b.visit_id ? -1 : 1)),
    order: ['rs-italian', 'pb-wreck', 'rs-turkey', 'jp-club', 'home-blt'],
  }].map((d) => ({ ...d, scores: expect.arrayContaining(d.scores) })));
  await expect.poll(() => ids(page)).toEqual(['rs-italian', 'pb-wreck', 'rs-turkey', 'jp-club']);
  await expect(page.getByTestId('rank-row').nth(1).locator('.score')).toHaveText('8.5');
});

test('anyone else who signs in gets their own empty log (R29: never the owner\'s), kept apart from the owner\'s', async ({ page }) => {
  const FRIEND = `h.${b64({ email: 'friend@example.com', exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;
  await mockApi(page);
  // The owner's Apps Script says this account isn't the owner.
  await page.route(`${API}**`, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(route.request().method() === 'POST'
    ? { ok: false, code: 'auth', error: 'This account is read-only' } : { ok: true, ...fixture }) }));
  const asked: string[] = [];
  let mine = { shops: [], sandwiches: [], visits: [], lists: { bread: ['Sourdough'], meat: ['Ham'] } } as Record<string, unknown>;
  await page.route('**/api', (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}');
    asked.push(`${body.action}:${body.idToken === FRIEND}`);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...mine }) });
  });
  await page.addInitScript((tok) => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ token: tok, email: 'friend@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
  }, FRIEND);
  await page.goto('/');
  await expect(page.getByTestId('empty-log')).toContainText('Your Sandwich Station is empty');
  await expect(page.getByTestId('card')).toHaveCount(0);
  await expect(page.getByTestId('demo-banner')).toHaveCount(0);
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await expect(page.getByRole('link', { name: 'New order' })).toBeVisible();
  expect(asked).toContain('all:true');

  // Their own sandwiches come back from their log, photos and all.
  const { fixture: f } = await import('../../src/domain/fixtures');
  mine = { ...f, visits: f.visits.map((v) => ({ ...v, photo_id: 'cf-abc' })) };
  await page.reload();
  await expect(page.getByTestId('card').first()).toBeVisible();
  await expect(page.getByTestId('empty-log')).toHaveCount(0);
  await expect(page.locator('img[src^="/api/photo/cf-abc"]').first()).toBeAttached();
});

test("someone else's chain flag hides the shop for them and waits for the owner", async ({ page, context }) => {
  const FRIEND = `h.${b64({ email: 'friend@example.com', exp: Math.floor(Date.now() / 1000) + 3600 })}.s`;
  await mockApi(page);
  const flags: unknown[] = [];
  await page.route(`${API}**`, (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...fixture }) });
    const body = JSON.parse(req.postData() ?? '{}');
    if (body.action === 'flagChain') { flags.push(body); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'pending' }) }); }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'auth', error: 'This account is read-only' }) });
  });
  await page.route('**/api', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, shops: [], sandwiches: [], visits: [], lists: { bread: [], meat: [] } }) }));
  await page.addInitScript((tok) => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ token: tok, email: 'friend@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
  }, FRIEND);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.665 });
  await page.goto('/');
  await expect(page.getByTestId('empty-log')).toBeVisible();
  await page.getByTestId('discover-toggle').click();
  const bari = page.getByTestId('discover-item').filter({ hasText: 'Bari Foods' });
  await bari.locator('.shop-row-body .muted').click();
  await page.getByTestId('discover-details').getByTestId('flag-chain').click();
  await expect(page.getByTestId('chain-note')).toHaveText("Bari Foods is hidden for you. The app's owner will review your flag.");
  await expect(bari).toHaveCount(0);
  expect(flags).toMatchObject([{ idToken: FRIEND, action: 'flagChain', data: { name: 'Bari Foods' } }]);
  await expect(page.getByTestId('chain-review')).toHaveCount(0); // reviewing is the owner's
});

for (const [label, size] of [['phone', { width: 390, height: 844 }], ['wide screen', { width: 1280, height: 800 }]] as const) {
  test(`on a ${label}, going back after editing a sandwich returns to the same spot in the list`, async ({ page }) => {
    await page.setViewportSize(size);
    await signedIn(page, (body) => body.action === 'saveVisit'
      ? { ok: true, shop_id: 'jp', sandwich_id: 'jp-club', visit_id: 'jp-club-1' }
      : { ok: true, email: 'owner@example.com' });
    await page.goto('/');
    await expect(page.getByTestId('card').first()).toBeVisible();
    // The fixture list is short: pad it so there is somewhere to scroll to.
    await page.addStyleTag({ content: '.home-list { padding-bottom: 3000px; }' });
    const scroller = label === 'phone' ? 'page' : 'pane';
    const scrollTo = (y: number) => page.evaluate(([where, top]) => {
      if (where === 'page') window.scrollTo(0, top as number);
      else document.querySelector('.home-list')!.scrollTop = top as number;
    }, [scroller, y] as const);
    const scrolled = () => page.evaluate((where) => where === 'page' ? window.scrollY : document.querySelector('.home-list')!.scrollTop, scroller);
    await scrollTo(400);
    const before = await scrolled();
    expect(before).toBeGreaterThan(300);

    // Open it the way a tap on its card does, without Playwright scrolling the card into view first.
    await page.getByTestId('card').filter({ hasText: 'Club' }).first().dispatchEvent('click');
    await expect(page).toHaveURL(/#\/s\/jp-club$/);
    await page.getByRole('link', { name: 'Edit sandwich or add a photo' }).click();
    await page.getByLabel('Sandwich name').fill('Turkey Club');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/#\/s\/jp-club$/);
    await page.locator('.detail .back').click();
    await expect(page.getByTestId('card').first()).toBeVisible();
    await expect.poll(scrolled).toBe(before);
  });
}

test('owner taps +1, picks a date, and logs a repeat as a new dated visit', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => { posts.push(body); return { ok: true, shop_id: 'potbelly', sandwich_id: 'pb-wreck', visit_id: 'pb-wreck-2' }; });
  await page.goto('/#/s/pb-wreck');
  await page.getByTestId('had-again').click();
  await page.getByLabel('Date had again').fill('2024-11-30');
  await page.getByTestId('again-save').click();
  await expect.poll(() => posts.find((p) => p.action === 'saveVisit')).toMatchObject({
    data: { sandwich: { sandwich_id: 'pb-wreck' }, visit: { overall: 5, price: 10, score_status: 'confirmed' } },
  });
  const sent = posts.find((p) => p.action === 'saveVisit') as { data: { visit: Record<string, unknown> } };
  expect(sent.data.visit.visit_id).toBeUndefined();
  expect(sent.data.visit.date).toBe('2024-11-30');
});

test('while a visit saves, Back and links are held and a notice says it is still saving', async ({ page }) => {
  let finish!: () => void;
  const done = new Promise<void>((r) => { finish = r; });
  await mockApi(page);
  await page.route(`${API}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      if (body.action === 'saveVisit') await done;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'owner@example.com', shop_id: 'jp', sandwich_id: 'jp-club', visit_id: 'jp-club-2' }) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...fixture }) });
  });
  await page.addInitScript((tok) => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ token: tok, email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
  }, TOKEN);
  await page.goto('/#/s/jp-club');
  await page.getByText('Edit visit').first().click();
  await expect(page.getByTestId('visit-form')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('saving-notice')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('saving-notice')).toContainText('Still saving');
  await expect(page.getByTestId('visit-form')).toBeVisible();
  expect(page.url()).toContain('#/edit/jp-club-2');
  finish();
  await expect(page.getByTestId('saving-notice')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/s\/jp-club/);
});

test('Cancel on the saving notice stops waiting and keeps the form', async ({ page }) => {
  await mockApi(page);
  await page.route(`${API}**`, async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      if (body.action === 'saveVisit') return; // never answers
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'owner@example.com' }) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...fixture }) });
  });
  await page.addInitScript((tok) => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ token: tok, email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
  }, TOKEN);
  await page.goto('/#/edit/jp-club-2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByTestId('cancel-save').click();
  await expect(page.getByTestId('saving-notice')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Save cancelled');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  expect(page.url()).toContain('#/edit/jp-club-2');
});

test('a generic name like "Turkey Sandwich" is offered as his own build, which saves as one', async ({ page }) => {
  const posts: Record<string, unknown>[] = [];
  await signedIn(page, (body) => {
    posts.push(body);
    if (body.action === 'saveVisit') return { ok: true, shop_id: 'red-star', sandwich_id: 'rs-turkey-sandwich', visit_id: 'rs-turkey-sandwich-1' };
    return { ok: true, email: 'owner@example.com' };
  });
  await page.goto('/#/add');
  await page.getByLabel('Shop', { exact: true }).selectOption('red-star');
  await expect(page.getByRole('radio', { name: 'From the menu' })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Sandwich name').fill('Turkey Sandwich');
  await expect(page.getByTestId('generic-hint')).toBeVisible();
  await page.getByTestId('generic-hint').getByRole('button', { name: 'Built my own' }).click();
  await expect(page.getByRole('radio', { name: 'Built my own' })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel("What's on it").fill('Turkey, pepper jack, giardiniera');
  await page.getByTestId('overall-7').click();
  await page.getByRole('button', { name: 'Save sandwich' }).click();
  await expect.poll(() => posts.find((p) => p.action === 'saveVisit')).toBeTruthy();
  const save = posts.find((p) => p.action === 'saveVisit') as { data: { sandwich: Record<string, unknown> } };
  expect(save.data.sandwich).toMatchObject({ name: 'Turkey Sandwich', custom: true, description: 'Turkey, pepper jack, giardiniera' });
  expect(save.data.sandwich.sandwich_id).toBeUndefined();
});

test('a sandwich had twice shows its average, and logging it again shows the score that ranks it', async ({ page }) => {
  await signedIn(page, () => ({ ok: true, email: 'owner@example.com' }));
  await page.goto('/#/s/jp-club');
  await expect(page.getByTestId('score-average')).toHaveText('Avg 7.5 · 2 visits');
  await page.locator('header:has(.detail-score)').screenshot({ path: '/tmp/repeat-avg-detail.png' });
  await page.getByRole('link', { name: 'Log another visit' }).click();
  await expect(page.getByTestId('score-last')).toContainText('Last time you gave it 8 on Jan 5, 2024');
  await page.getByTestId('score-last').locator('xpath=..').screenshot({ path: '/tmp/repeat-last-score.png' });
});

test('a late member response cannot replace the shop list after sign-out', async ({ page }) => {
  await mockApi(page);
  await page.route(`${API}**`, (route) => route.request().method() === 'POST'
    ? route.fulfill({ json: { ok: false, code: 'auth', error: 'This account is read-only' } }) : route.fallback());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api', async (route) => {
    await gate;
    return route.fulfill({ json: { ok: true, ...fixture, sandwiches: [], visits: [], shops: [] } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('sandwich-log:auth:v1', JSON.stringify({ email: 'member@example.com', token: 'sample', exp: Date.now() / 1000 + 3600 }));
    localStorage.setItem('sandwich-log:auth:role', 'member');
  });
  const request = page.waitForRequest('**/api');
  await page.goto('/');
  await request;
  await page.getByRole('button', { name: 'Click for menu' }).click();
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('card')).toHaveCount(4);
  release();
  await page.waitForFunction(() => !!localStorage.getItem('sandwich-log:data:v1:member@example.com'));
  await expect(page.getByTestId('card')).toHaveCount(4);
});
