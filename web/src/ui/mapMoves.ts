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
    const b = m.getBounds();
    onMove({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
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
