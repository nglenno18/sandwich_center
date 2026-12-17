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
