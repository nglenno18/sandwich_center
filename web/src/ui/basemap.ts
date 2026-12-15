import L from 'leaflet';

/** CARTO Positron: a quiet, free basemap (no key). Labels sit on their own layer so they only appear once zoomed in. */
const CARTO = 'https://{s}.basemaps.cartocdn.com/{style}/{z}/{x}/{y}{r}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
const LABELS_FROM_ZOOM = 13;

/** The background map tiles, shared by every map in the app so they all look the same. */
export function addBasemap(m: L.Map): void {
  L.tileLayer(CARTO, { style: 'light_nolabels', subdomains: 'abcd', maxZoom: 20, attribution: ATTRIBUTION, className: 'basemap' } as L.TileLayerOptions).addTo(m);
  const labels = m.createPane('labels');
  labels.style.zIndex = '350'; // above tiles, below pins
  labels.style.pointerEvents = 'none';
  L.tileLayer(CARTO, { style: 'light_only_labels', subdomains: 'abcd', maxZoom: 20, minZoom: LABELS_FROM_ZOOM, pane: 'labels', className: 'basemap-labels' } as L.TileLayerOptions).addTo(m);
}
