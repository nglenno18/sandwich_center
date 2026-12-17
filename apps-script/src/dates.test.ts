import { describe, expect, it } from 'vitest';
import { applyDates } from './dates';
import { fakeTables } from './fakes';
import { TABS } from './schema';
import { readDataset } from './store';

function sheet() {
  const t = fakeTables();
  const h = TABS.Visits;
  const row = (o: Record<string, string | number>) => h.map((c) => o[c] ?? '');
  t.Visits.values = [
    [...h],
    row({ visit_id: 'a-1', sandwich_id: 'a', date_quality: 'unknown', overall: 7, notes: 'crusty' }),
    row({ visit_id: 'b-1', sandwich_id: 'b', date: '2024-02-03', date_quality: 'exact', overall: 8 }),
    row({ visit_id: 'c-1', sandwich_id: 'c', date_quality: 'unknown', overall: 5 }),
  ];
  return t;
}

describe('applyDates (R5 photo dates)', () => {
  it('fills only visits without a date and keeps everything else', () => {
    const t = sheet();
    const r = applyDates(
      { version: 1, dates: [{ visit_id: 'a-1', date: '2021-07-07' }, { visit_id: 'b-1', date: '2020-01-01' }, { visit_id: 'gone-1', date: '2022-01-01' }] },
      t,
    );
    expect(r.applied).toEqual(['a-1']);
    expect(r.kept).toEqual([{ visit_id: 'b-1', sheet: '2024-02-03', photo: '2020-01-01' }]);
    expect(r.missing).toEqual(['gone-1']);
    const v = readDataset(t).visits;
    expect(v.find((x) => x.visit_id === 'a-1')).toMatchObject({ date: '2021-07-07', date_quality: 'exact', overall: 7, notes: 'crusty' });
    expect(v.find((x) => x.visit_id === 'b-1')).toMatchObject({ date: '2024-02-03' });
    expect(v.find((x) => x.visit_id === 'c-1')).toMatchObject({ date: null, date_quality: 'unknown' });
    expect(t.Visits.values).toHaveLength(4); // no rows added
  });

  it('is safe to run twice', () => {
    const t = sheet();
    const file = { version: 1, dates: [{ visit_id: 'a-1', date: '2021-07-07' }] };
    applyDates(file, t);
    const r = applyDates(file, t);
    expect(r.applied).toEqual([]);
    expect(r.kept).toHaveLength(1);
  });

  it('rejects malformed dates', () => {
    expect(() => applyDates({ version: 1, dates: [{ visit_id: 'a-1', date: '7/7/21' }] }, sheet())).toThrow(/Bad date/);
  });
});
