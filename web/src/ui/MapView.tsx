import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'preact/hooks';
import type { Pin } from '../domain/logic';
import type { LatLng } from '../domain/types';
import { scoreColor } from './format';

const CHICAGO: L.LatLngTuple = [41.88, -87.75];

/** CARTO Positron: a quiet, free basemap (no key). Labels sit on their own layer so they only appear once zoomed in. */
const CARTO = 'https://{s}.basemaps.cartocdn.com/{style}/{z}/{x}/{y}{r}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
const LABELS_FROM_ZOOM = 13;

interface Props {
  pins: Pin[];
  selectedShop: string | null;
  onSelect: (shopId: string) => void;
  onClear?: () => void;
  me: LatLng | null;
}

export function MapView({ pins, selectedShop, onSelect, onClear, me }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const meLayer = useRef<L.CircleMarker | null>(null);
  const fitted = useRef(false);
  const clearRef = useRef(onClear);
  clearRef.current = onClear;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(CHICAGO, 10);
    L.tileLayer(CARTO, { style: 'light_nolabels', subdomains: 'abcd', maxZoom: 20, attribution: ATTRIBUTION, className: 'basemap' } as L.TileLayerOptions).addTo(m);
    const labels = m.createPane('labels');
    labels.style.zIndex = '350'; // above tiles, below pins
    labels.style.pointerEvents = 'none';
    L.tileLayer(CARTO, { style: 'light_only_labels', subdomains: 'abcd', maxZoom: 20, minZoom: LABELS_FROM_ZOOM, pane: 'labels', className: 'basemap-labels' } as L.TileLayerOptions).addTo(m);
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
        color: p.wishlist ? '#3b3b3b' : '#fff',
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
      meLayer.current = L.circleMarker([me.lat, me.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#2b6cb0', fillOpacity: 1 })
        .bindTooltip('You are here')
        .addTo(m);
    }
  }, [me]);

  return <div ref={el} class="map" role="region" aria-label="Map of sandwich shops" data-testid="map" />;
}
