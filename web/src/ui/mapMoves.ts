import type L from 'leaflet';
import type { Bbox } from '../domain/area';

/**
 * Calls back with the visible area after he moves the map himself: a drag, a wheel or pinch zoom, or the
 * zoom buttons. Moves the app makes (fitting pins or an outline) don't count. For "Search this area".
 */
export function watchUserMoves(m: L.Map, onMove: (b: Bbox) => void) {
  let byHand = false;
  const mark = () => { byHand = true; };
  m.on('dragstart', mark);
  const box = m.getContainer();
  box.addEventListener('wheel', mark, { passive: true });
  box.addEventListener('touchstart', (e) => { if (e.touches.length > 1) mark(); }, { passive: true });
  box.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.leaflet-control-zoom')) mark(); }, true);
  m.on('moveend', () => {
    if (!byHand) return;
    byHand = false;
    onMove(visibleBounds(m));
  });
}

/**
 * After a dot is tapped, the shop card opens over part of the map (the right side on wide screens, the
 * bottom on phones). Once it's on screen, slide the map so the dot sits in the middle of what's still visible.
 */
export function keepClearOfCard(m: L.Map, at: L.LatLngExpression) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const card = document.querySelector('[data-testid="shop-card"]')?.getBoundingClientRect();
    if (!card) return;
    const box = m.getContainer().getBoundingClientRect();
    const p = m.latLngToContainerPoint(at);
    const x = box.left + p.x;
    const y = box.top + p.y;
    const pad = 24;
    const sideBySide = card.top <= box.top + 80 && card.left > box.left;
    if (sideBySide) {
      const right = card.left - pad;
      if (x > right) m.panBy([x - (box.left + right) / 2, 0]);
    } else {
      const bottom = Math.min(card.top, box.bottom) - pad;
      const top = Math.max(box.top, 0) + pad;
      if (y > bottom || y < top) m.panBy([0, y - (top + bottom) / 2]);
    }
  }));
}

/**
 * The part of the map he can actually see: not what's under the Detour start/end card at the top, below the
 * bottom of the screen, or under the list sheet that slides up over the map on phones.
 */
export function visibleBounds(m: L.Map): Bbox {
  const box = m.getContainer().getBoundingClientRect();
  let top = 0, bottom = box.height;
  const form = document.querySelector('.detour-form')?.getBoundingClientRect();
  // On a wide map most of the upper row remains visible beside the trip card.
  if (form && box.width - form.width < 120 && form.bottom > box.top && form.bottom < box.bottom) top = form.bottom - box.top;
  const viewH = window.visualViewport?.height ?? window.innerHeight;
  bottom = Math.min(bottom, viewH - box.top);
  const list = document.querySelector('.home-list')?.getBoundingClientRect();
  if (list && list.top > box.top + top && list.top < box.top + bottom) bottom = list.top - box.top;
  if (bottom - top < 40) { top = 0; bottom = box.height; } // nothing sensible left: use the whole map
  const nw = m.containerPointToLatLng([0, top]);
  const se = m.containerPointToLatLng([box.width, bottom]);
  return { south: se.lat, west: nw.lng, north: nw.lat, east: se.lng };
}
