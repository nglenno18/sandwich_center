import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { DRILL_KINDS, type DrillKind } from '../domain/drill';
import { isSaving, nudge } from '../data/saveLock';

export type Route =
  | { name: 'home' }
  | { name: 'sandwich'; id: string; /** Open at this visit (from a photo on the shop page). */ visit?: string }
  | { name: 'shop'; id: string }
  | { name: 'editSandwich'; id: string }
  | { name: 'wishlist' }
  | { name: 'stats' }
  | { name: 'areas'; area?: string }
  | { name: 'drill'; kind: DrillKind; value: string; period?: string }
  | { name: 'add'; shopId?: string; sandwichId?: string; copyFrom?: string }
  | { name: 'edit'; visitId: string }
  | { name: 'review' };

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = new URLSearchParams(query);
  switch (parts[0]) {
    case 's': return parts[1] ? { name: 'sandwich', id: parts[1], ...(q.get('visit') ? { visit: q.get('visit')! } : {}) } : { name: 'home' };
    case 'shop': return parts[1] ? { name: 'shop', id: parts[1] } : { name: 'home' };
    case 'edit-sandwich': return parts[1] ? { name: 'editSandwich', id: parts[1] } : { name: 'home' };
    case 'wishlist': return { name: 'wishlist' };
    case 'stats': {
      const kind = parts[1] as DrillKind;
      if (!DRILL_KINDS.includes(kind)) return { name: 'stats' };
      const period = q.get('p');
      return period ? { name: 'drill', kind, value: parts[2] ?? '', period } : { name: 'drill', kind, value: parts[2] ?? '' };
    }
    case 'add': return { name: 'add', shopId: q.get('shop') ?? undefined, sandwichId: q.get('sandwich') ?? undefined, copyFrom: q.get('copy') ?? undefined };
    case 'edit': return parts[1] ? { name: 'edit', visitId: parts[1] } : { name: 'home' };
    case 'review': return { name: 'review' };
    case 'areas': return parts[1] ? { name: 'areas', area: parts[1] } : { name: 'areas' };
    default: return { name: 'home' };
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'sandwich': return `#/s/${encodeURIComponent(r.id)}${r.visit ? `?visit=${encodeURIComponent(r.visit)}` : ''}`;
    case 'shop': return `#/shop/${encodeURIComponent(r.id)}`;
    case 'editSandwich': return `#/edit-sandwich/${encodeURIComponent(r.id)}`;
    case 'add': {
      const q = new URLSearchParams();
      if (r.shopId) q.set('shop', r.shopId);
      if (r.sandwichId) q.set('sandwich', r.sandwichId);
      if (r.copyFrom) q.set('copy', r.copyFrom);
      const s = q.toString();
      return `#/add${s ? `?${s}` : ''}`;
    }
    case 'edit': return `#/edit/${encodeURIComponent(r.visitId)}`;
    case 'drill': {
      const p = r.period && r.period !== 'all' ? `?p=${encodeURIComponent(r.period)}` : '';
      return `#/stats/${r.kind}${r.value ? `/${encodeURIComponent(r.value)}` : ''}${p}`;
    }
    case 'areas': return `#/areas${r.area ? `/${encodeURIComponent(r.area)}` : ''}`;
    case 'home': return '#/';
    default: return `#/${r.name}`;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    let current = location.hash;
    const on = () => {
      if (isSaving()) {
        // Back or a link mid-save: put the address back (no hashchange) and stay on the page.
        history.pushState(null, '', current || '#/');
        nudge();
        return;
      }
      current = location.hash;
      rememberListScroll();
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/**
 * Where the home list was scrolled to when he left it (to a sandwich, a shop, an edit form…), so coming back
 * puts him at the same spot. Phones scroll the whole page; wide screens scroll the list pane beside the map.
 */
let listScroll: { page: number; pane: number } | null = null;

/** Called as the hash changes, while the page being left is still on screen. Only the home list is remembered. */
function rememberListScroll() {
  const pane = document.querySelector<HTMLElement>('.home-list');
  if (pane) listScroll = { page: window.scrollY, pane: pane.scrollTop };
}

/** Puts the home list back where he left it, once it has rendered (`ready`). */
export function useRestoreListScroll(ready: boolean) {
  useLayoutEffect(() => {
    if (!ready || !listScroll) return;
    const { page, pane } = listScroll;
    listScroll = null;
    const el = document.querySelector<HTMLElement>('.home-list');
    if (el) el.scrollTop = pane;
    window.scrollTo(0, page);
  }, [ready]);
}
