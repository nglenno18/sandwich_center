import { describe, expect, it } from 'vitest';
import { editableFields, sandwichEditPayload, shopSummary } from './edit';
import { fixture } from './fixtures';
import { buildViews } from './logic';

const club = fixture.sandwiches.find((s) => s.sandwich_id === 'jp-club')!;

describe('sandwichEditPayload', () => {
  it('names the visit without changing any visit fields', () => {
    const p = sandwichEditPayload('jp-club', 'jp-club-2', { ...editableFields(club), name: ' Club Deluxe ' });
    expect(p.visit).toEqual({ visit_id: 'jp-club-2' });
    expect(p.shop_id).toBe('jp');
    expect(p.sandwich).toMatchObject({ sandwich_id: 'jp-club', shop_id: 'jp', name: 'Club Deluxe', homemade: false, compare_to: ['rs-turkey'] });
  });
  it('puts a new photo on the chosen visit', () => {
    expect(sandwichEditPayload('jp-club', 'jp-club-1', editableFields(club), 'photo-9').visit).toEqual({ visit_id: 'jp-club-1', photo_id: 'photo-9' });
  });
  it('moves a sandwich to another shop', () => {
    const p = sandwichEditPayload('jp-club', 'jp-club-2', { ...editableFields(club), shop_id: 'red-star' });
    expect(p.shop_id).toBe('red-star');
    expect(p.sandwich.shop_id).toBe('red-star');
  });
  it('homemade clears the shop', () => {
    const p = sandwichEditPayload('jp-club', 'jp-club-2', { ...editableFields(club), homemade: true });
    expect(p.shop_id).toBeUndefined();
    expect(p.sandwich).toMatchObject({ shop_id: '', homemade: true });
  });
  it('never compares a sandwich to itself', () => {
    const p = sandwichEditPayload('jp-club', 'jp-club-2', { ...editableFields(club), compare_to: ['jp-club', 'rs-italian'] });
    expect(p.sandwich.compare_to).toEqual(['rs-italian']);
  });
});

describe('shopSummary', () => {
  it('counts sandwiches and visits and averages scores', () => {
    const views = buildViews(fixture).filter((v) => v.shop?.shop_id === 'red-star');
    expect(shopSummary(views)).toEqual({ sandwiches: 2, visits: 2, avg: 7.5, best: 9 });
  });
  it('handles a shop with nothing scored', () => expect(shopSummary([])).toEqual({ sandwiches: 0, visits: 0, avg: null, best: null }));
});
