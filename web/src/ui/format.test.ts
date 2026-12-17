import { describe, expect, it } from 'vitest';
import { formatDate, formatKm, photoUrl, pinColor, PIN_GREENS, PIN_UNSCORED, scoreColor, SCORE_RAMP, UNSCORED } from './format';

describe('format', () => {
  it('photoUrl builds a Drive thumbnail URL, empty when no photo', () => {
    expect(photoUrl('abc', 400)).toBe('https://drive.google.com/thumbnail?id=abc&sz=w400');
    expect(photoUrl('')).toBe('');
  });
  it('scoreColor ramps with score and greys unscored', () => {
    expect(scoreColor(null)).toBe(UNSCORED);
    expect(scoreColor(3)).toBe(SCORE_RAMP[0]);
    expect(scoreColor(10)).toBe(SCORE_RAMP[4]);
  });
  it('formatDate shows Undated for null', () => {
    expect(formatDate(null)).toBe('Undated');
    expect(formatDate('2024-01-05')).toMatch(/2024/);
  });
  it('formatKm shows miles', () => {
    expect(formatKm(1.609344)).toBe('1.0 mi');
    expect(formatKm(null)).toBe('');
  });
});

describe('pinColor', () => {
  it('greens get darker as scores climb', () => {
    expect(pinColor(null)).toBe(PIN_UNSCORED);
    expect(pinColor(3)).toBe(PIN_GREENS[0]);
    expect(pinColor(9)).toBe(PIN_GREENS[4]);
  });
});
