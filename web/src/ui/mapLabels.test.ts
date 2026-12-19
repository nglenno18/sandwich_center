import { describe, expect, it } from 'vitest';
import { labelHtml, placeLabels } from './mapLabels';

const size = { w: 400, h: 300 };
const box = (x: number, y: number, keep = false) => ({ x, y, r: 8, w: 100, h: 16, keep });

describe('placeLabels', () => {
  it('puts a lone label on the right', () => {
    expect(placeLabels([box(100, 100)], size)).toEqual(['right']);
  });

  it('moves the second label when two pins sit side by side', () => {
    // The second pin sits right where the first label would end; its own right side is clear.
    const [a, b] = placeLabels([box(100, 100), box(160, 100)], size);
    expect(a).not.toBe('right'); // would run over the second pin
    expect(b).toBe('right');
  });

  it('stacks labels of pins one above the other instead of overlapping', () => {
    const sides = placeLabels([box(100, 100), box(100, 110)], size);
    expect(sides[0]).toBe('right');
    expect(sides[1]).not.toBe('right');
    expect(sides[1]).not.toBeNull();
  });

  it('flips to the left near the right edge', () => {
    expect(placeLabels([box(380, 100)], size)).toEqual(['left']);
  });

  it('hides a label with nowhere to go, but never a kept one', () => {
    const crowd = [box(100, 100), box(100, 100), box(100, 100), box(100, 100), box(100, 100)];
    const sides = placeLabels(crowd, size);
    expect(sides.filter(Boolean).length).toBeLessThan(5);
    expect(placeLabels([...crowd, box(100, 100, true)], size).at(-1)).toBe('right');
  });
});

describe('labelHtml', () => {
  it('shows his score in bold and a projected one dotted', () => {
    expect(labelHtml('Bari', { score: 9 })).toBe('Bari <b>9</b>');
    expect(labelHtml('Racine Bakery', { score: 7.36, projected: true })).toContain('<i class="pin-guess" title="Projected rating">7.4</i>');
    expect(labelHtml('A & B', null)).toBe('A &#38; B');
  });
});
