import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'preact/hooks';
import type { AreaShape } from '../data/areas';
import type { Pin } from '../domain/logic';
import type { NewPlace } from '../domain/nearby';
import type { LatLng } from '../domain/types';
import { otherPopup, OTHER_COLOR } from './AreaMap';
import { addBasemap } from './basemap';
import { scoreColor } from './format';

const CHICAGO: L.LatLngTuple = [41.88, -87.75];


interface Props {
  pins: Pin[];
  selectedShop: string | null;
  onSelect: (shopId: string) => void;
  onClear?: () => void;
  me: LatLng | null;
  /** Shaded area outlines (the "Areas" toggle); tapping one calls onArea with its name. */
  areas?: AreaShape[];
  activeArea?: string | null;
  onArea?: (name: string) => void;
  /** "Find something new": the search circle and the new places in it, as small grey dots. */
  discover?: { center: LatLng; km: number; places: NewPlace[] } | null;
  focusPlace?: string | null;
  onPlace?: (id: string) => void;
}

export function MapView({ pins, selectedShop, onSelect, onClear, me, areas = [], activeArea = null, onArea, discover = null, focusPlace = null, onPlace }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const areaLayer = useRef<L.LayerGroup | null>(null);
  const areaRef = useRef(onArea);
  areaRef.current = onArea;
  const meLayer = useRef<L.CircleMarker | null>(null);
  const newLayer = useRef<L.LayerGroup | null>(null);
  const newMarkers = useRef(new Map<string, L.CircleMarker>());
  const placeRef = useRef(onPlace);
  placeRef.current = onPlace;
  const fitted = useRef(false);
  const clearRef = useRef(onClear);
  clearRef.current = onClear;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(CHICAGO, 10);
    addBasemap(m);
    areaLayer.current = L.layerGroup().addTo(m); // added first so pins draw on top
    newLayer.current = L.layerGroup().addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', () => clearRef.current?.());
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
    const g = areaLayer.current;
    if (!g) return;
    g.clearLayers();
    for (const a of areas) {
      const active = a.name === activeArea;
      const color = scoreColor(Math.round(a.avg));
      L.geoJSON({ type: 'Feature', properties: {}, geometry: a.geometry } as GeoJSON.Feature, {
        style: {
          color: active ? '#1a1a1a' : color, weight: active ? 3 : 1.5, opacity: 0.9,
          fillColor: color, fillOpacity: active ? 0.5 : 0.3, dashArray: a.approximate ? '5 5' : undefined,
          className: `area area-${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${active ? ' area-active' : ''}`,
        },
      })
        .bindTooltip(`${a.name} · avg ${a.avg.toFixed(1)} · ${a.count} sandwich${a.count === 1 ? '' : 'es'}`, { sticky: true })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); areaRef.current?.(a.name); })
        .addTo(g);
    }
  }, [areas, activeArea]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    meLayer.current?.remove();
    if (me) {
      meLayer.current = L.circleMarker([me.lat, me.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#1a1a1a', fillOpacity: 1 })
        .bindTooltip('You are here')
        .addTo(m);
    }
  }, [me]);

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
  }, [circleKey]); // redraw and refit only when the circle moves, not when places change

  const newPlaces = discover?.places;
  useEffect(() => {
    const g = newLayer.current;
    if (!g) return;
    g.clearLayers();
    newMarkers.current.clear();
    for (const o of newPlaces ?? []) {
      const marker = L.circleMarker([o.lat, o.lng], { radius: 6, color: '#fff', weight: 1.5, fillColor: OTHER_COLOR, fillOpacity: 0.95, className: 'pin pin-other pin-new' })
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
    marker.bringToFront().openPopup();
    if (!m.getBounds().pad(-0.1).contains(marker.getLatLng())) m.panTo(marker.getLatLng());
  }, [focusPlace, newPlaces]);

  return <div ref={el} class="map" role="region" aria-label="Map of sandwich shops" data-testid="map" />;
}
