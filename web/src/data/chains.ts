import { useEffect, useState } from 'preact/hooks';
import { API_URL } from './api';

/**
 * Shops flagged as chains, so New mode leaves them out: the approved list from the owner's Sheet, plus flags
 * this person made that are still waiting for the owner (hidden for them meanwhile). Kept on the device.
 */
const APPROVED_KEY = 'sandwich-log:chains:v1';
const MINE_KEY = 'sandwich-log:chains:mine:v1';

const read = (key: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const write = (key: string, v: string[]) => {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full: in memory only */ }
};

let approved = typeof localStorage === 'undefined' ? [] : read(APPROVED_KEY);
let mine = typeof localStorage === 'undefined' ? [] : read(MINE_KEY);
const listeners = new Set<() => void>();
const all = () => [...new Set([...approved, ...mine])];
let current = all();
const changed = () => { current = all(); listeners.forEach((f) => f()); };

export function chainNames(): string[] {
  return current;
}

/** The current list; components re-render when it changes. */
export function useChainNames(): string[] {
  const [v, setV] = useState(current);
  useEffect(() => {
    const f = () => setV(current);
    listeners.add(f);
    f();
    return () => { listeners.delete(f); };
  }, []);
  return v;
}

export function setApprovedChains(names: string[]) {
  approved = names;
  // A flag of mine that was approved or turned down no longer needs keeping here.
  write(APPROVED_KEY, approved);
  changed();
}

/** Hide a shop for this person right away, whether or not the owner has approved it yet. */
export function hideChainLocally(name: string) {
  if (!mine.includes(name)) mine = [...mine, name];
  write(MINE_KEY, mine);
  changed();
}

export function unhideChainLocally(name: string) {
  mine = mine.filter((n) => n !== name);
  approved = approved.filter((n) => n !== name);
  write(MINE_KEY, mine);
  write(APPROVED_KEY, approved);
  changed();
}

/** Fetch the approved list from the Apps Script. Keeps the last list when it can't. */
export async function refreshChains(url = API_URL, fetchFn: typeof fetch = fetch): Promise<void> {
  if (!url) return;
  try {
    const res = await fetchFn(`${url}${url.includes('?') ? '&' : '?'}action=chains`, { redirect: 'follow' });
    if (!res.ok) return;
    const b = (await res.json()) as { ok?: boolean; chains?: unknown };
    if (b.ok && Array.isArray(b.chains)) setApprovedChains(b.chains.filter((x): x is string => typeof x === 'string'));
  } catch {
    // Offline: keep the list we have.
  }
}
