import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'preact/hooks';
import type { Pin } from '../domain/logic';
import type { NewPlace } from '../domain/nearby';
import type { LatLng } from '../domain/types';
import { otherPopup } from './AreaMap';
import { addBasemap } from './basemap';
import { scoreColor } from './format';

const CHICAGO: L.LatLngTuple = [41.88, -87.75];
/** Zoom for "show me where I am": a few blocks around you, street names visible. */
const ME_ZOOM = 15;


interface Props {
  pins: Pin[];
  selectedShop: string | null;
  onSelect: (shopId: string) => void;
  onClear?: () => void;
  me: LatLng | null;
  /** Shows a locate-me button under the zoom controls; the map zooms in once `me` arrives. */
  onLocate?: () => void;
  locating?: boolean;
  /** "Find something new": the search circle and the new places in it, as small grey dots. */
  discover?: { center: LatLng; km: number; places: NewPlace[]; searching: boolean } | null;
  focusPlace?: string | null;
  onPlace?: (id: string) => void;
}

export function MapView({ pins, selectedShop, onSelect, onClear, me, onLocate, locating = false, discover = null, focusPlace = null, onPlace }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const locateRef = useRef(onLocate);
  locateRef.current = onLocate;
  const locateBtn = useRef<HTMLButtonElement | null>(null);
  const meLayer = useRef<L.CircleMarker | null>(null);
  const newLayer = useRef<L.LayerGroup | null>(null);
  const newMarkers = useRef(new Map<string, L.Marker>());
  const placeRef = useRef(onPlace);
  placeRef.current = onPlace;
  const discoverRef = useRef(discover);
  discoverRef.current = discover;
  const fitted = useRef(false);
  const meRef = useRef(me);
  const shownMe = useRef(me);
  meRef.current = me;
  const clearRef = useRef(onClear);
  clearRef.current = onClear;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(CHICAGO, 10);
    addBasemap(m);
    newLayer.current = L.layerGroup().addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', () => clearRef.current?.());
    if (locateRef.current) {
      const Locate = L.Control.extend({
        onAdd() {
          const bar = L.DomUtil.create('div', 'leaflet-bar locate-control');
          const btn = L.DomUtil.create('button', 'locate-btn', bar);
          btn.type = 'button';
          btn.title = 'Show my location';
          btn.setAttribute('aria-label', 'Show my location');
          btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" stroke-width="2"/></svg>';
          L.DomEvent.disableClickPropagation(bar);
          L.DomEvent.on(btn, 'click', () => {
            // On phones the list can be scrolled up over the map; bring the whole map back into view.
            if (window.scrollY > 0 && getComputedStyle(el.current!.parentElement!).position === 'sticky') window.scrollTo({ top: 0, behavior: 'smooth' });
            const here = meRef.current;
            if (here) m.flyTo([here.lat, here.lng], Math.max(m.getZoom(), ME_ZOOM));
            locateRef.current?.(); // refresh the fix; the effect below recenters when it lands
          });
          locateBtn.current = btn;
          return bar;
        },
      });
      new Locate({ position: 'topleft' }).addTo(m);
    }
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const p of pins) {
      const selected = p.shop.shop_id === selectedShop;
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: selected ? 11 : 8,
        color: p.wishlist ? '#3b3b3b' : '#555555',
        weight: p.wishlist ? 2.5 : 2,
        fillColor: p.wishlist ? '#fff' : scoreColor(p.bestScore),
        fillOpacity: p.wishlist ? 0.9 : 1,
        className: `pin${p.wishlist ? ' pin-wishlist' : ''}${selected ? ' pin-selected' : ''}`,
      });
      const label = p.wishlist
        ? `${p.shop.name} · want to try`
        : `${p.shop.name} · ${p.bestScore != null ? `best ${p.bestScore}/10` : 'unscored'} · ${p.count} sandwich${p.count === 1 ? '' : 'es'}`;
      marker.bindTooltip(label, { direction: 'top', offset: [0, -6] });
      marker.on('click', (e) => { L.DomEvent.stopPropagation(e); onSelect(p.shop.shop_id); });
      marker.addTo(g);
      if (selected) marker.bringToFront();
    }
    if (!fitted.current && pins.length) {
      m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { padding: [24, 24], maxZoom: 13 });
      fitted.current = true;
    }
  }, [pins, selectedShop, onSelect]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    meLayer.current?.remove();
    if (me) {
      meLayer.current = L.circleMarker([me.lat, me.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#1a1a1a', fillOpacity: 1, className: 'me-dot' })
        .bindTooltip('You are here')
        .addTo(m);
      // A new fix (from the locate button or "Near me"): zoom to you and the blocks around you.
      // A fix the map already had when it opened doesn't move it.
      // With "Find something new" on, the search circle sets the view instead.
      if (me !== shownMe.current && !discoverRef.current) m.flyTo([me.lat, me.lng], Math.max(m.getZoom(), ME_ZOOM));
    }
    shownMe.current = me;
  }, [me]);

  useEffect(() => {
    locateBtn.current?.classList.toggle('locating', locating);
  }, [locating]);

  const circleKey = discover ? `${discover.center.lat},${discover.center.lng},${discover.km}` : '';
  const circleLayer = useRef<L.Circle | null>(null);
  useEffect(() => {
    const m = map.current;
    circleLayer.current?.remove();
    circleLayer.current = null;
    if (!m || !discover) return;
    circleLayer.current = L.circle([discover.center.lat, discover.center.lng], {
      radius: discover.km * 1000, color: '#1a1a1a', weight: 1.5, dashArray: '6 6', fill: false, interactive: false, className: 'discover-circle',
    }).addTo(m);
    m.fitBounds(circleLayer.current.getBounds(), { padding: [12, 12] });
    circleLayer.current.getElement()?.classList.toggle('discover-searching', discover.searching);
  }, [circleKey]); // redraw and refit only when the circle moves, not when places change

  const searching = !!discover?.searching;
  useEffect(() => {
    circleLayer.current?.getElement()?.classList.toggle('discover-searching', searching);
  }, [searching, circleKey]);

  const newPlaces = discover?.places;
  useEffect(() => {
    const g = newLayer.current;
    if (!g) return;
    g.clearLayers();
    newMarkers.current.clear();
    for (const o of newPlaces ?? []) {
      const marker = L.marker([o.lat, o.lng], {
        icon: L.divIcon({ className: 'new-pin', html: '<span>✦</span>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12], tooltipAnchor: [0, -12] }),
        title: o.name, keyboard: true,
      })
        .bindTooltip(o.name, { direction: 'top', offset: [0, -4] })
        .bindPopup(otherPopup(o))
        .on('click', (e) => { L.DomEvent.stopPropagation(e); placeRef.current?.(o.id); })
        .addTo(g);
      newMarkers.current.set(o.id, marker);
    }
  }, [newPlaces]);

  useEffect(() => {
    const m = map.current;
    const marker = focusPlace ? newMarkers.current.get(focusPlace) : undefined;
    if (!m || !marker) return;
    marker.setZIndexOffset(1000).openPopup();
    if (!m.getBounds().pad(-0.1).contains(marker.getLatLng())) m.panTo(marker.getLatLng());
  }, [focusPlace, newPlaces]);

  return <div ref={el} class="map" role="region" aria-label="Map of sandwich shops" data-testid="map" />;
}
