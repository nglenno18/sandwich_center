import L from 'leaflet';

/**
 * OpenStreetMap's standard tiles: free and keyless. CARTO's free tiles now stamp an "API KEY REQUIRED"
 * watermark, so they were dropped. styles.css mutes these tiles so the pins carry the color.
 */
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** The background map tiles, shared by every map in the app so they all look the same. */
export function addBasemap(m: L.Map): void {
  L.tileLayer(OSM, { maxZoom: 19, attribution: ATTRIBUTION, className: 'basemap' }).addTo(m);
}
