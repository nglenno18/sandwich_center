import { useEffect, useState } from 'preact/hooks';

/**
 * While a save is running, the app holds the page: Back, links and tabs are blocked and a "Still saving…"
 * notice shows, so he can't leave (or start another edit) halfway through a write.
 */
let running = 0;
let nudges = 0;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

export function isSaving(): boolean {
  return running > 0;
}

/** Runs `fn` with the page held. Release happens before the caller navigates away on success. */
export async function whileSaving<T>(fn: () => Promise<T>): Promise<T> {
  running++;
  notify();
  try {
    return await fn();
  } finally {
    running--;
    notify();
  }
}

/** Someone tried to leave mid-save: the notice says so again. */
export function nudge() {
  nudges++;
  notify();
}

/** { saving, nudges }: re-renders when a save starts or ends, or when leaving was blocked. */
export function useSaveLock(): { saving: boolean; nudges: number } {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);
  return { saving: running > 0, nudges };
}

// Closing or reloading the tab mid-save asks first.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (!isSaving()) return;
    e.preventDefault();
    e.returnValue = '';
  });
}
