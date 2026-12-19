import { expect, test } from 'vitest';
import { visit } from './fixtures';
import { groupRepeats, repeatPayload, sameExperience } from './repeats';

const base = { sandwich_id: 'lm', overall: 8, bread_score: 4, mods: 'No mayo', notes: 'Great\nCrusty', price: 12, score_status: 'confirmed' as const };

test('same scores, price, changes and notes count as the same experience, whatever the date or photo', () => {
  const a = visit({ ...base, visit_id: 'a', date: '2024-01-01', photo_id: 'p' });
  const b = visit({ ...base, visit_id: 'b', date: '2024-02-01', notes: 'Great\n Crusty \n' });
  expect(sameExperience(a, b)).toBe(true);
  expect(sameExperience(a, { ...b, overall: 7 })).toBe(false);
  expect(sameExperience(a, { ...b, mods: '' })).toBe(false);
});

test('back-to-back repeats group together; a different visit in between splits them', () => {
  const v = (id: string, overall = 8) => visit({ ...base, visit_id: id, overall });
  const groups = groupRepeats([v('1'), v('2'), v('3', 6), v('4'), v('5')]);
  expect(groups.map((g) => g.map((x) => x.visit_id))).toEqual([['1', '2'], ['3'], ['4', '5']]);
});

test('a repeat is a new dated visit with the same details and no photo', () => {
  const p = repeatPayload(visit({ ...base, visit_id: 'lm-1', photo_id: 'p' }), '2026-12-18');
  expect(p.visit.visit_id).toBeUndefined();
  expect(p.visit).not.toHaveProperty('photo_id');
  expect(p).toMatchObject({ sandwich: { sandwich_id: 'lm' }, visit: { date: '2026-12-18', overall: 8, mods: 'No mayo', notes: 'Great\nCrusty', price: 12 } });
});
