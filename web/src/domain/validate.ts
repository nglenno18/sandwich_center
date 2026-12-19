import type { Visit } from './types';

const inRange = (n: number | null, lo: number, hi: number, step = 1) => n == null || (Number.isInteger(n / step) && n >= lo && n <= hi);

function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validateVisit(v: Visit): string[] {
  const errors: string[] = [];
  if (!inRange(v.overall, 1, 10, 0.5)) errors.push('overall must be 1–10, in half points');
  for (const k of ['bread_score', 'fillings_score', 'value_score'] as const) {
    if (!inRange(v[k], 1, 5)) errors.push(`${k} must be 1–5`);
  }
  if (v.date != null && !isDate(v.date)) errors.push('date must be YYYY-MM-DD');
  if (v.price != null && !(v.price >= 0)) errors.push('price must be 0 or more');
  return errors;
}
