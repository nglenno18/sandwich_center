import { describe, expect, it } from 'vitest';
import { sortNewPlaces } from './Discover';
import type { NewPlace } from '../domain/nearby';

const place = (name: string, km: number): NewPlace => ({ id: name, name, lat: 0, lng: 0, kind: 'Deli', address: '', website: '', km });

describe('sortNewPlaces', () => {
  const list = [place('Far Good', 3), place('Near Meh', 0.5), place('Mid Unrated', 1)];
  const score = (o: NewPlace) => ({ 'Far Good': 8.5, 'Near Meh': 6 } as Record<string, number>)[o.name] ?? null;
  it('sorts nearest first', () => {
    expect(sortNewPlaces(list, 'distance', score).map((o) => o.name)).toEqual(['Near Meh', 'Mid Unrated', 'Far Good']);
  });
  it("sorts by Claude's rating, unrated last", () => {
    expect(sortNewPlaces(list, 'rating', score).map((o) => o.name)).toEqual(['Far Good', 'Near Meh', 'Mid Unrated']);
  });
});
