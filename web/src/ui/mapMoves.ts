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
