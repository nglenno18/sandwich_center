import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'preact/hooks';
import type { AreaBoundary, Bbox, OtherShop } from '../domain/area';
import type { Pin } from '../domain/logic';
import { addBasemap } from './basemap';
import { keepClearOfCard, watchUserMoves } from './mapMoves';
import { googleMapsUrl, googleSearchUrl, pinColor, WISH_EDGE, WISH_YELLOW } from './format';

/** Places not on his lists: the same dark ✦ marker as the home map's New mode, so they stand out from his green and yellow pins. */
export const OTHER_COLOR = '#1a1a1a';

interface Props {
  boundary: AreaBoundary | null;
  pins: Pin[];
  others: OtherShop[];
  onSelect: (shopId: string) => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function otherPopup(o: OtherShop): string {
  const site = /^https?:\/\//.test(o.website) ? `<a href="${esc(o.website)}" target="_blank" rel="noopener">Website</a>` : '';
  const osm = o.source === 'google' ? '' : `<a href="https://www.openstreetmap.org/${esc(o.id)}" target="_blank" rel="noopener">OpenStreetMap</a>`;
  const links = [site, osm].filter(Boolean).join(' · ');
  const address = o.address ? ` · <a href="${esc(googleMapsUrl(o))}" target="_blank" rel="noopener">${esc(o.address)}</a>` : '';
  return `<strong><a class="place-name" href="${esc(googleSearchUrl(o))}" target="_blank" rel="noopener" data-testid="popup-google">${esc(o.name)}</a></strong>`
    + `<br><span class="muted">${esc(o.kind)}${address}</span>`
    + `<br><span class="muted">Not on your lists yet</span>${links ? `<br>${links}` : ''}`;
}

/** One area shaded, with his shops as score-colored pins and other sandwich places as dark ✦ markers on top. */
export function AreaMap({ boundary, pins, others, onSelect, onUserMove, focusOther = null, loading = false }: Props & { onUserMove?: (b: Bbox) => void; focusOther?: { id: string } | null; loading?: boolean }) {
  const outline = useRef<L.GeoJSON | null>(null);
  const otherMarkers = useRef(new Map<string, L.Marker>());
  const userMoveRef = useRef(onUserMove);
  userMoveRef.current = onUserMove;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const shade = useRef<L.LayerGroup | null>(null);
  const mine = useRef<L.LayerGroup | null>(null);
  const rest = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current).setView([41.88, -87.75], 12);
    addBasemap(m);
    shade.current = L.layerGroup().addTo(m);
    rest.current = L.layerGroup().addTo(m);
    mine.current = L.layerGroup().addTo(m);
    watchUserMoves(m, (b) => userMoveRef.current?.(b));
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = shade.current;
    if (!m || !g) return;
    g.clearLayers();
    if (!boundary) {
      // Without animation: a zoom still running when the outline arrives would undo the next fit.
      if (pins.length) m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { padding: [32, 32], maxZoom: 14, animate: false });
      return;
    }
    const layer = L.geoJSON({ type: 'Feature', properties: {}, geometry: boundary.geometry } as GeoJSON.Feature, {
      style: {
        color: '#1a1a1a', weight: 2, opacity: 0.9, fillColor: '#808080', fillOpacity: 0.15,
        dashArray: boundary.approximate ? '6 6' : undefined,
      },
      interactive: false,
    }).addTo(g);
    outline.current = layer;
    m.fitBounds(layer.getBounds(), { padding: [24, 24], maxZoom: 15, animate: false });
  }, [boundary, pins]);

  useEffect(() => {
    const g = mine.current;
    if (!g) return;
    g.clearLayers();
    for (const p of pins) {
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: 9,
        color: p.wishlist ? WISH_EDGE : '#2f4f2f',
        weight: p.wishlist ? 2.5 : 2,
        fillColor: p.wishlist ? WISH_YELLOW : pinColor(p.bestScore),
        fillOpacity: 1,
        className: `pin${p.wishlist ? ' pin-wishlist' : ''}`,
      });
      const label = p.wishlist
        ? `${p.shop.name} · want to try`
        : `${p.shop.name} · ${p.bestScore != null ? `best ${p.bestScore}/10` : 'unscored'} · ${p.count} sandwich${p.count === 1 ? '' : 'es'}`;
      marker.bindTooltip(label, { direction: 'top', offset: [0, -6] });
      marker.on('click', (e) => { L.DomEvent.stopPropagation(e); onSelect(p.shop.shop_id); if (map.current) keepClearOfCard(map.current, [p.lat, p.lng]); });
      marker.addTo(g);
    }
  }, [pins, onSelect]);

  useEffect(() => {
    const g = rest.current;
    if (!g) return;
    g.clearLayers();
    otherMarkers.current.clear();
    for (const o of others) {
      // A marker, not a circle, so it sits above his pins instead of hiding under them.
      const marker = L.marker([o.lat, o.lng], {
        icon: L.divIcon({ className: 'new-pin pin-other', html: '<span>✦</span>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12], tooltipAnchor: [0, -12] }),
        keyboard: false,
      })
        .bindTooltip(o.name, { direction: 'top', offset: [0, -4] })
        .bindPopup(otherPopup(o))
        .addTo(g);
      otherMarkers.current.set(o.id, marker);
    }
  }, [others]);

  // The outline pulses while shops are still loading, like the search circle on the home map.
  useEffect(() => {
    outline.current?.eachLayer((l) => (l as L.Path).getElement?.()?.classList.toggle('discover-searching', loading));
  }, [loading, boundary]);

  // A shop picked from the list under the map: center on it and open its popup.
  useEffect(() => {
    const m = map.current;
    const marker = focusOther ? otherMarkers.current.get(focusOther.id) : undefined;
    if (!m || !marker) return;
    m.setView(marker.getLatLng(), Math.max(m.getZoom(), 15), { animate: false });
    marker.openPopup();
  }, [focusOther, others]);

  return <div ref={el} class="map" role="region" aria-label="Map of the area" data-testid="area-map" />;
}
