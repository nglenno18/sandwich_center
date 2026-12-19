import { render, screen, cleanup } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { buildViews } from '../domain/logic';
import { fixture, sandwich } from '../domain/fixtures';
import { CARD_MAX, ShopCard, shopSandwiches } from './ShopCard';

afterEach(cleanup);
const redStar = fixture.shops.find((s) => s.shop_id === 'red-star')!;

test('a shop with two sandwiches lists both and needs no "View all"', () => {
  const views = shopSandwiches(buildViews(fixture), 'red-star');
  expect(views).toHaveLength(2);
  render(<ShopCard shop={redStar} views={views} onClose={() => {}} />);
  expect(screen.getAllByTestId('shop-item')).toHaveLength(2);
  expect(screen.queryByTestId('shop-card-all')).toBeNull();
});

test('a shop with more than two sandwiches shows the best two and "View all" to the shop page', () => {
  const extra = ['Cubano', 'Meatball'].map((name) => sandwich({ sandwich_id: `rs-${name}`, shop_id: 'red-star', name }));
  const views = shopSandwiches(buildViews({ ...fixture, sandwiches: [...fixture.sandwiches, ...extra] }), 'red-star');
  expect(views).toHaveLength(4);
  render(<ShopCard shop={redStar} views={views} onClose={() => {}} />);
  const items = screen.getAllByTestId('shop-item');
  expect(items).toHaveLength(CARD_MAX);
  expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining(views[0].sandwich.name), expect.stringContaining(views[1].sandwich.name)]);
  const all = screen.getByTestId('shop-card-all');
  expect(all.textContent).toBe('View all 4 →');
  expect(all.getAttribute('href')).toBe(screen.getByTestId('shop-card-page').getAttribute('href'));
  expect(screen.getByText('4 sandwiches')).toBeTruthy();
});
