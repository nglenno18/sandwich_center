import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import type { AreaBoundary, Bbox, OtherShop } from '../domain/area';
import type { Pin } from '../domain/logic';
import { addBasemap } from './basemap';
import { keepClearOfCard, watchUserMoves } from './mapMoves';
import { googleMapsUrl, googleSearchUrl, pinColor, WISH_EDGE, WISH_YELLOW } from './format';
import { declutter, labelHtml, type Labeled } from './mapLabels';
import { predictShopScore } from '../domain/predict';
import type { SandwichView, Shop } from '../domain/types';
import { placeAsShop } from './Discover';

/** Name labels show once zoomed in, or whenever few enough pins are on screen to stay readable (as on the home map). */
const LABEL_ZOOM = 14;
const LABEL_MAX_IN_VIEW = 15;

/** Places not on his lists: the same dark ✦ marker as the home map's New mode, so they stand out from his green and yellow pins. */
export const OTHER_COLOR = '#1a1a1a';

interface Props {
  boundary: AreaBoundary | null;
  pins: Pin[];
  others: OtherShop[];
  onSelect: (shopId: string) => void;
  /** His sandwiches, for Claude's projected rating on shops he hasn't scored. */
  views?: SandwichView[];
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
export function AreaMap({ boundary, pins, others, onSelect, onUserMove, focusOther = null, loading = false, views }: Props & { onUserMove?: (b: Bbox) => void; focusOther?: { id: string } | null; loading?: boolean }) {
  const outline = useRef<L.GeoJSON | null>(null);
  const otherMarkers = useRef(new Map<string, L.Marker>());
  const userMoveRef = useRef(onUserMove);
  userMoveRef.current = onUserMove;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const shade = useRef<L.LayerGroup | null>(null);
  const mine = useRef<L.LayerGroup | null>(null);
  const rest = useRef<L.LayerGroup | null>(null);
  const labeled = useRef<{ mine: Labeled[]; others: Labeled[] }>({ mine: [], others: [] });
  const updateLabels = useRef(() => {});
  updateLabels.current = () => {
    const m = map.current;
    if (!m) return;
    const all = [...labeled.current.mine, ...labeled.current.others];
    const view = m.getBounds();
    const on = m.getZoom() >= LABEL_ZOOM || all.filter((l) => view.contains(l.marker.getLatLng())).length <= LABEL_MAX_IN_VIEW;
    m.getContainer().classList.toggle('labels-on', on);
    if (on) declutter(m, all);
  };
  const guessFor = useMemo(() => {
    const cache = new Map<string, number | null>();
    return (id: string, shop: () => Shop) => {
      if (!views) return null;
      if (!cache.has(id)) cache.set(id, predictShopScore(shop(), views)?.score ?? null);
      return cache.get(id)!;
    };
  }, [views]);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current).setView([41.88, -87.75], 12);
    addBasemap(m);
    shade.current = L.layerGroup().addTo(m);
    rest.current = L.layerGroup().addTo(m);
    mine.current = L.layerGroup().addTo(m);
    watchUserMoves(m, (b) => userMoveRef.current?.(b));
    m.on('zoomend moveend', () => updateLabels.current());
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
    labeled.current.mine = [];
    for (const p of pins) {
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: 9,
        color: p.wishlist ? WISH_EDGE : '#2f4f2f',
        weight: p.wishlist ? 2.5 : 2,
        fillColor: p.wishlist ? WISH_YELLOW : pinColor(p.bestScore),
        fillOpacity: 1,
        className: `pin${p.wishlist ? ' pin-wishlist' : ''}`,
      });
      const guess = p.wishlist || p.bestScore == null ? guessFor(p.shop.shop_id, () => p.shop) : null;
      const rating = !p.wishlist && p.bestScore != null ? { score: p.bestScore } : guess != null ? { score: guess, projected: true } : null;
      marker.bindTooltip(labelHtml(p.shop.name, rating), {
        permanent: true, direction: 'right', offset: [14, 0], className: `pin-label${p.wishlist ? ' pin-label-wish' : ''}`,
      });
      labeled.current.mine.push({ marker, r: 10, priority: 100 + (rating?.projected ? rating.score - 10 : rating?.score ?? -10) });
      marker.on('click', (e) => { L.DomEvent.stopPropagation(e); onSelect(p.shop.shop_id); if (map.current) keepClearOfCard(map.current, [p.lat, p.lng]); });
      marker.addTo(g);
    }
    updateLabels.current();
  }, [pins, onSelect, guessFor]);

  useEffect(() => {
    const g = rest.current;
    if (!g) return;
    g.clearLayers();
    otherMarkers.current.clear();
    labeled.current.others = [];
    for (const o of others) {
      const guess = guessFor(o.id, () => placeAsShop(o));
      // A marker, not a circle, so it sits above his pins instead of hiding under them.
      const marker = L.marker([o.lat, o.lng], {
        icon: L.divIcon({ className: 'new-pin pin-other', html: '<span>✦</span>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12], tooltipAnchor: [0, 0] }),
        keyboard: false,
      })
        .bindTooltip(labelHtml(o.name, guess != null ? { score: guess, projected: true } : null), { permanent: true, direction: 'right', offset: [17, 0], className: 'pin-label pin-label-new' })
        .bindPopup(otherPopup(o))
        .addTo(g);
      otherMarkers.current.set(o.id, marker);
      labeled.current.others.push({ marker, r: 13, priority: guess ?? 0 });
    }
    updateLabels.current();
  }, [others, guessFor]);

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
