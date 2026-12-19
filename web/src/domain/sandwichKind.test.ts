import { describe, expect, it } from 'vitest';
import { looksGeneric } from './sandwichKind';

describe('looksGeneric', () => {
  it('spots names that only list ingredients', () => {
    for (const n of ['Turkey Sandwich', 'turkey', 'Ham and cheese on rye', 'Roast Beef Sub', 'BLT', 'Chicken salad sandwich', 'Turkey & Swiss']) {
      expect(looksGeneric(n), n).toBe(true);
    }
  });

  it('leaves named menu items alone', () => {
    for (const n of ['Italian Beef', 'The Godfather', 'Cuban', 'Turkey Bacon Ranch Supreme', 'Jibarito', 'Sandwich', '']) {
      expect(looksGeneric(n), n).toBe(false);
    }
  });

  it('uses the app’s own meat and bread lists too', () => {
    expect(looksGeneric('Mortadella sandwich')).toBe(false);
    expect(looksGeneric('Mortadella sandwich', ['Mortadella'])).toBe(true);
  });
});
