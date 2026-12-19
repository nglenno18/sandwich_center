/**
 * Is a place open at a given moment, from its OpenStreetMap opening_hours? Reads the common forms
 * ("Mo-Fr 07:00-15:00; Sa 08:00-14:00; Su off", "24/7", "10:00-20:00", overnight "18:00-02:00").
 * Holiday rules (PH, SH) are skipped. Anything else it can't read gives null: unknown, not closed.
 */

const DAY_KEYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

type Span = [number, number]; // minutes from that day's midnight; end may pass 1440 for overnight

function parseDays(sel: string): number[] | null {
  const days = new Set<number>();
  for (const piece of sel.split(',')) {
    const [a, b] = piece.split('-');
    const i = DAY_KEYS.indexOf(a);
    const j = b ? DAY_KEYS.indexOf(b) : i;
    if (i < 0 || j < 0) return null;
    for (let k = i; ; k = (k + 1) % 7) { days.add(k); if (k === j) break; }
  }
  return [...days];
}

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

function parseTimes(s: string): Span[] | null {
  if (/^(off|closed)$/i.test(s)) return [];
  const spans: Span[] = [];
  for (const r of s.split(',')) {
    const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\+?$/.exec(r.trim());
    if (!m) return null;
    const a = mins(m[1]);
    let b = mins(m[2]);
    if (b <= a) b += 1440; // runs past midnight
    spans.push([a, b]);
  }
  return spans;
}

/** Each weekday's opening spans, or null when the text isn't in a form it can read. */
export function weekSpans(raw: string): Span[][] | null {
  const text = raw.trim();
  if (!text) return null;
  if (text === '24/7') return Array.from({ length: 7 }, () => [[0, 1440] as Span]);
  const week: Span[][] = Array.from({ length: 7 }, () => []);
  for (const part of text.split(';').map((p) => p.trim()).filter(Boolean)) {
    if (/^(PH|SH)\b/.test(part)) continue;
    const m = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)(?:,PH)?\s+(.+)$/.exec(part);
    const days = m ? parseDays(m[1]) : [0, 1, 2, 3, 4, 5, 6];
    const spans = parseTimes(m ? m[2].trim() : part);
    if (!days || !spans) return null;
    for (const d of days) week[d] = spans; // a later rule replaces an earlier one for its days
  }
  return week;
}

export interface OpenState {
  open: boolean;
  /** When open: minutes until it closes. When closed: minutes until it next opens (null if not within a week). */
  minutes: number | null;
}

/** Open or closed at `at`, by the device's clock and time zone. Null when the hours are unknown. */
export function openAt(raw: string | undefined, at: Date): OpenState | null {
  const week = raw ? weekSpans(raw) : null;
  if (!week) return null;
  const day = at.getDay();
  const now = at.getHours() * 60 + at.getMinutes();
  // Today's spans, and yesterday's that run past midnight.
  const live: Span[] = [...week[day], ...week[(day + 6) % 7].map(([a, b]) => [a - 1440, b - 1440] as Span)];
  const hit = live.find(([a, b]) => a <= now && now < b);
  if (hit) return { open: true, minutes: hit[1] - now };
  let next: number | null = null;
  for (let k = 0; k < 7 && next == null; k++) {
    const starts = week[(day + k) % 7].map(([a]) => a + k * 1440).filter((a) => a > now).sort((x, y) => x - y);
    if (starts.length) next = starts[0] - now;
  }
  return { open: false, minutes: next };
}
