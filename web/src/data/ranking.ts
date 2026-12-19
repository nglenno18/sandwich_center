/** His dragged order, kept on this device until the Sheet has it (or for good, if the Sheet can't take it yet). */
const KEY = 'sandwich-log:ranking:v1';

export function readLocalOrder(storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): string[] | null {
  try {
    const raw = storage?.getItem(KEY);
    const v = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : null;
  } catch {
    return null;
  }
}

export function writeLocalOrder(order: string[] | null, storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage) {
  try {
    if (order) storage?.setItem(KEY, JSON.stringify(order));
    else storage?.removeItem(KEY);
  } catch {
    // Storage blocked: the order still holds until the page reloads.
  }
}

/** New scores from dragging (visit id → score), kept on this device until the Sheet has them. */
const SCORES_KEY = 'sandwich-log:scores:v1';

export function readPendingScores(storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): Record<string, number> {
  try {
    const v = JSON.parse(storage?.getItem(SCORES_KEY) ?? 'null');
    return v && typeof v === 'object' && Object.values(v).every((x) => typeof x === 'number') ? v : {};
  } catch {
    return {};
  }
}

export function writePendingScores(scores: Record<string, number>, storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage) {
  try {
    if (Object.keys(scores).length) storage?.setItem(SCORES_KEY, JSON.stringify(scores));
    else storage?.removeItem(SCORES_KEY);
  } catch {
    // Storage blocked: the scores still show until the page reloads.
  }
}
