import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { name: 'home' }
  | { name: 'sandwich'; id: string }
  | { name: 'wishlist' }
  | { name: 'stats' }
  | { name: 'add'; shopId?: string; sandwichId?: string }
  | { name: 'edit'; visitId: string }
  | { name: 'review' };

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = new URLSearchParams(query);
  switch (parts[0]) {
    case 's': return parts[1] ? { name: 'sandwich', id: parts[1] } : { name: 'home' };
    case 'wishlist': return { name: 'wishlist' };
    case 'stats': return { name: 'stats' };
    case 'add': return { name: 'add', shopId: q.get('shop') ?? undefined, sandwichId: q.get('sandwich') ?? undefined };
    case 'edit': return parts[1] ? { name: 'edit', visitId: parts[1] } : { name: 'home' };
    case 'review': return { name: 'review' };
    default: return { name: 'home' };
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'sandwich': return `#/s/${encodeURIComponent(r.id)}`;
    case 'add': {
      const q = new URLSearchParams();
      if (r.shopId) q.set('shop', r.shopId);
      if (r.sandwichId) q.set('sandwich', r.sandwichId);
      const s = q.toString();
      return `#/add${s ? `?${s}` : ''}`;
    }
    case 'edit': return `#/edit/${encodeURIComponent(r.visitId)}`;
    case 'home': return '#/';
    default: return `#/${r.name}`;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
