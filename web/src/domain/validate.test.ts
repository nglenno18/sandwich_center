import { describe, expect, it } from 'vitest';
import { visit } from './fixtures';
import { validateVisit } from './validate';

describe('validateVisit (R10, R12, R22)', () => {
  const ok = visit({ visit_id: 'v', sandwich_id: 's', overall: 7, date: '2026-12-15', date_quality: 'exact' });
  it('accepts a valid visit', () => expect(validateVisit(ok)).toEqual([]));
  it('rejects out of range scores', () => {
    expect(validateVisit({ ...ok, overall: 11 })).toContain('overall must be 1–10, in half points');
    expect(validateVisit({ ...ok, overall: 8.3 })).toContain('overall must be 1–10, in half points');
    expect(validateVisit({ ...ok, overall: 8.5 })).toEqual([]);
    expect(validateVisit({ ...ok, bread_score: 3.5 })).toContain('bread_score must be 1–5');
    expect(validateVisit({ ...ok, bread_score: 0 })).toContain('bread_score must be 1–5');
  });
  it('rejects bad dates and negative price', () => {
    expect(validateVisit({ ...ok, date: '2026-13-01' })).toContain('date must be YYYY-MM-DD');
    expect(validateVisit({ ...ok, price: -1 })).toContain('price must be 0 or more');
  });
  it('price is optional', () => expect(validateVisit({ ...ok, price: null })).toEqual([]));
});
