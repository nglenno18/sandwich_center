import { describe, expect, it } from 'vitest';
import { openAt, weekSpans } from './hours';

// Sat Dec 19 2026 and Mon Dec 21 2026, local time.
const sat = (h: number, m = 0) => new Date(2026, 11, 19, h, m);
const mon = (h: number, m = 0) => new Date(2026, 11, 21, h, m);

describe('openAt', () => {
  const deli = 'Mo-Fr 07:00-15:00; Sa 08:00-14:00; Su off';
  it('is open inside the hours, with minutes until closing', () => {
    expect(openAt(deli, sat(13, 30))).toEqual({ open: true, minutes: 30 });
    expect(openAt(deli, mon(7))).toEqual({ open: true, minutes: 480 });
  });
  it('is closed outside them, with minutes until it next opens', () => {
    expect(openAt(deli, sat(14, 57))).toEqual({ open: false, minutes: (24 - 14) * 60 - 57 + 24 * 60 + 7 * 60 }); // Mon 7 AM
    expect(openAt(deli, mon(6, 30))).toEqual({ open: false, minutes: 30 });
  });
  it('handles 24/7, all-week hours and overnight spans', () => {
    expect(openAt('24/7', sat(3))?.open).toBe(true);
    expect(openAt('10:00-20:00', sat(21))?.open).toBe(false);
    expect(openAt('Fr,Sa 18:00-02:00', new Date(2026, 11, 20, 1, 0))).toEqual({ open: true, minutes: 60 }); // Sun 1 AM, Sat night
  });
  it('lets a later rule replace an earlier one, and skips holidays', () => {
    expect(openAt('Mo-Su 09:00-17:00; Sa off; PH off', sat(12))?.open).toBe(false);
    expect(openAt('Mo-Su 09:00-17:00; Sa off; PH off', mon(12))?.open).toBe(true);
  });
  it('says unknown for missing or unreadable hours', () => {
    expect(openAt('', sat(12))).toBeNull();
    expect(openAt(undefined, sat(12))).toBeNull();
    expect(openAt('sunrise-sunset', sat(12))).toBeNull();
    expect(weekSpans('Mo-Fr 07:00-15:00 "call ahead"')).toBeNull();
  });
});
