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

/** Thrown by `whileSaving` when he taps Cancel on the notice. */
export class SaveCancelled extends Error {
  constructor() {
    super('Save cancelled. If it had already reached your sheet it may still have saved, so check the sandwich page.');
    this.name = 'SaveCancelled';
  }
}

let cancelCurrent: (() => void) | null = null;

/**
 * Runs `fn` with the page held. Release happens before the caller navigates away on success.
 * Cancel (on the notice) stops waiting at once and throws `SaveCancelled`; `fn` should check `signal`
 * between steps so a cancelled save doesn't go on to its next write (e.g. saving after a photo upload).
 */
export async function whileSaving<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  let stop!: () => void;
  const cancelled = new Promise<never>((_, reject) => { stop = () => { ctrl.abort(); reject(new SaveCancelled()); }; });
  cancelCurrent = stop;
  running++;
  notify();
  try {
    return await Promise.race([fn(ctrl.signal), cancelled]);
  } finally {
    if (cancelCurrent === stop) cancelCurrent = null;
    running--;
    notify();
  }
}

/** Cancel on the notice: stop the save that's running. */
export function cancelSave() {
  cancelCurrent?.();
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
