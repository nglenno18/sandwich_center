import { describe, expect, it } from 'vitest';
import { href, parseHash } from './route';

describe('routes', () => {
  it('round-trips', () => {
    for (const r of [
      { name: 'home' }, { name: 'sandwich', id: 'a b' }, { name: 'wishlist' }, { name: 'stats' },
      { name: 'add', shopId: 'rs' }, { name: 'edit', visitId: 'v-1' }, { name: 'review' },
    ] as const) {
      expect(parseHash(href(r))).toEqual(r.name === 'add' ? { name: 'add', shopId: 'rs', sandwichId: undefined } : r);
    }
  });
  it('unknown paths go home', () => expect(parseHash('#/nope')).toEqual({ name: 'home' }));
});
