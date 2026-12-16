import { describe, expect, it } from 'vitest';
import { sandwich, shop, visit } from './fixtures';
import { buildViews } from './logic';
import { predictShopScore } from './predict';
import type { Dataset } from './types';

const data: Dataset = {
  shops: [
    shop({ shop_id: 'a', geography: 'West Town', chain: 'local' }),
    shop({ shop_id: 'b', geography: 'West Town', chain: 'local' }),
    shop({ shop_id: 'c', geography: 'Loop', chain: 'chain', lat: 41.0, lng: -87.0 }),
    shop({ shop_id: 'd', geography: 'Loop', chain: 'chain', lat: 41.0, lng: -87.0 }),
    shop({ shop_id: 'new-local', geography: 'West Town', chain: 'local', status: 'wishlist' }),
    shop({ shop_id: 'new-chain', geography: 'Loop', chain: 'chain', status: 'wishlist', lat: 41.0, lng: -87.0 }),
  ],
  sandwiches: ['a', 'b', 'c', 'd'].flatMap((s) => [1, 2].map((n) => sandwich({ sandwich_id: `${s}${n}`, shop_id: s, bread: s < 'c' ? 'Baguette' : 'Wheat' }))),
  visits: [],
  lists: { bread: [], meat: [] },
};
const scores: Record<string, number> = { a: 9, b: 8, c: 5, d: 4 };
data.visits = data.sandwiches.map((s) => visit({ visit_id: `${s.sandwich_id}-1`, sandwich_id: s.sandwich_id, overall: scores[s.shop_id] }));
const views = buildViews(data);
const byId = (id: string) => data.shops.find((s) => s.shop_id === id)!;

describe('predictShopScore', () => {
  it('rates an untried local spot in a loved area above an untried chain', () => {
    const local = predictShopScore(byId('new-local'), views)!;
    const chain = predictShopScore(byId('new-chain'), views)!;
    expect(local.score).toBeGreaterThan(7);
    expect(chain.score).toBeLessThan(5.5);
    expect(local.reasons.map((r) => r.label)).toContain('West Town');
    expect(local.basis).toBe(8);
  });
  it('never uses the shop’s own sandwiches', () => {
    const p = predictShopScore(byId('a'), views)!;
    expect(p.basis).toBe(6);
    expect(p.reasons.map((r) => r.label)).toContain('Baguette');
  });
  it('needs a few scored sandwiches', () => expect(predictShopScore(byId('a'), views.slice(0, 2))).toBeNull());
  it('adds up: average plus listed reasons and small ones', () => {
    const p = predictShopScore(byId('new-local'), views)!;
    const sum = p.base + p.reasons.reduce((n, r) => n + r.effect, 0) + p.small;
    expect(Math.round(sum * 10) / 10).toBe(p.score);
    expect(p.reasons.find((r) => r.label === 'West Town')!.avg).toBe(8.5);
  });
  it('stays on the 1–10 scale', () => {
    const p = predictShopScore(byId('new-local'), views)!;
    expect(p.score).toBeGreaterThanOrEqual(1);
    expect(p.score).toBeLessThanOrEqual(10);
  });
});
