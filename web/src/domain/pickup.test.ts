import { expect, test } from 'vitest';
import { fromGoogle } from './area';
import { pickup, pickupEnd } from './pickup';

test('secondary sandwich tags retain restaurant and bar results without implying quick service', () => {
  for (const type of ['restaurant', 'bar', 'pub']) {
    const [place] = fromGoogle([{ id: '1', name: 'Sample Kitchen', type, types: [type, 'sandwich_shop'], lat: 41, lng: -87, address: '', label: '' }]);
    expect(place.venue).toBe(type);
    expect(pickup(place, 7).text).toContain('22–37');
    expect(pickup(place).quick).toBe(false);
  }
});
test('quick estimates, unknowns and conservative total order', () => {
  const deli = {venue:'deli'};
  expect(pickup(deli).quick).toBe(true);
  expect(pickup({venue:'fast_food'}).quick).toBe(false);
  expect(pickupEnd(deli, 8)).toBeLessThan(pickupEnd({venue:'restaurant'}, 5));
  expect(pickupEnd(undefined)).toBe(Infinity);
  expect(pickup(undefined, 4).text).not.toContain('total');
});
