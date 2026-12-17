/**
 * The list he last opened a sandwich from (his ranking, a shop, a stats list), so the sandwich page can step to
 * the previous and next one in it. Kept for this browser tab only.
 */
export interface NavContext { label: string; back: string; ids: string[] }

const KEY = 'sandwich-log:nav:v1';

export function saveNavContext(ctx: NavContext, storage: Storage | undefined = typeof sessionStorage === 'undefined' ? undefined : sessionStorage) {
  try { storage?.setItem(KEY, JSON.stringify(ctx)); } catch { /* storage blocked: no arrows */ }
}

export function readNavContext(storage: Storage | undefined = typeof sessionStorage === 'undefined' ? undefined : sessionStorage): NavContext | null {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null');
    return v && typeof v.label === 'string' && typeof v.back === 'string' && Array.isArray(v.ids) ? v : null;
  } catch {
    return null;
  }
}

/** Where `id` sits in the list, and its neighbours; null if it isn't in it. */
export function stepsFor(ctx: NavContext | null, id: string): { at: number; total: number; prev: string | null; next: string | null } | null {
  const at = ctx ? ctx.ids.indexOf(id) : -1;
  if (!ctx || at < 0) return null;
  return { at: at + 1, total: ctx.ids.length, prev: ctx.ids[at - 1] ?? null, next: ctx.ids[at + 1] ?? null };
}
