import { pickupNode } from './Pickup';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import type { Pin } from '../domain/logic';
import type { SandwichView } from '../domain/types';
import { predictShopScore } from '../domain/predict';
import { placeAsShop } from './Discover';
import { declutter, labelHtml, type Labeled } from './mapLabels';
import { homeRadiusKm, type NewPlace } from '../domain/nearby';
import type { AreaBoundary, Bbox } from '../domain/area';
import { keepClearOfCard, visibleBounds, watchUserMoves } from './mapMoves';
import type { LatLng } from '../domain/types';
import { otherPopup } from './AreaMap';
import { addBasemap } from './basemap';
import { pinColor, WISH_EDGE, WISH_YELLOW } from './format';

export { shortName } from './mapLabels';
/** Name labels show once zoomed in, or whenever few enough pins are on screen to stay readable. */
const LABEL_ZOOM = 13;
const LABEL_MAX_IN_VIEW = 12;
/** Fit padding that keeps pins clear of the mode switch on top and leaves room for labels on the right. */
/** fitBounds, but after any zoom animation still running: Leaflet drops a jump made mid-animation. */
function fitAfterZoom(m: L.Map, b: L.LatLngBounds, opts: L.FitBoundsOptions) {
  if ((m as unknown as { _animatingZoom?: boolean })._animatingZoom) m.once('zoomend', () => m.fitBounds(b, opts));
  else m.fitBounds(b, opts);
}
const LABEL_ROOM = { paddingTopLeft: [36, 64] as L.PointTuple, paddingBottomRight: [96, 28] as L.PointTuple };

const CHICAGO: L.LatLngTuple = [41.88, -87.75];
/** Zoom for "show me where I am": a few blocks around you, street names visible. */
const ME_ZOOM = 15;


interface Props {
  /** A place he typed in New mode: fit the map to it. */
  goTo?: Bbox | null;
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
  /** Which set of pins is showing; when it changes (e.g. "Want to try" turned on) the map zooms to fit them. */
  fitKey?: string;
  /** Areas mode: the selected area's outline, shaded. */
  outline?: AreaBoundary | null;
  /** Adds a new place to his want-to-try list; when given, new-place popups get a "Want to try" button. */
  onSaveNew?: (o: NewPlace) => Promise<void>;
  /** Called with the visible area after he pans or zooms the map himself (not when the app moves it). */
  onUserMove?: (b: Bbox) => void;
  /** Read the bounds at the moment a search is requested, even without a manual pan. */
  boundsRef?: { current: (() => Bbox) | null };
  /** Detour mode: the drive from start to end, drawn as a line with its two ends marked. */
  route?: { line: LatLng[]; from: LatLng; to: LatLng } | null;
  /** Extra lines for a new place's popup (e.g. its detour), or null for none. */
  placeInfo?: (id: string) => PlaceInfo | null;
  /** Detour: ids of shops and new places that will be closed when he'd get there, comma-separated. Their pins are dimmed. */
  closedIds?: string;
  /** His sandwiches: when given, labels of shops he hasn't scored show Claude's projected rating. */
  views?: SandwichView[];
}

export function MapView({ pins, selectedShop, onSelect, onClear, me, onLocate, locating = false, discover = null, focusPlace = null, onPlace, fitKey = '', outline = null, onSaveNew, onUserMove, boundsRef, goTo = null, route = null, views, placeInfo, closedIds = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const locateRef = useRef(onLocate);
  locateRef.current = onLocate;
  const locateBtn = useRef<HTMLButtonElement | null>(null);
  const meLayer = useRef<L.Marker | null>(null);
  const newLayer = useRef<L.LayerGroup | null>(null);
  const newMarkers = useRef(new Map<string, L.Marker>());
  const placeRef = useRef(onPlace);
  placeRef.current = onPlace;
  const saveNewRef = useRef(onSaveNew);
  const placeInfoRef = useRef(placeInfo);
  placeInfoRef.current = placeInfo;
  const routeRef = useRef(route);
  routeRef.current = route;
  saveNewRef.current = onSaveNew;
  const canSaveNew = !!onSaveNew;
  const discoverRef = useRef(discover);
  discoverRef.current = discover;
  const fitted = useRef(false);
  const movedByHand = useRef(false);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  /** Every labeled pin, so labels can be moved apart after each pan or zoom. */
  const labeled = useRef<{ mine: Labeled[]; added: Labeled[] }>({ mine: [], added: [] });
  const updateLabelsRef = useRef(() => {});
  updateLabelsRef.current = () => {
    const m = map.current;
    if (!m) return;
    const view = m.getBounds();
    let inView = 0;
    for (const g of [layer.current, newLayer.current]) {
      g?.eachLayer((l) => { if ('getLatLng' in l && view.contains((l as L.Marker).getLatLng())) inView++; });
    }
    const on = m.getZoom() >= LABEL_ZOOM || inView <= LABEL_MAX_IN_VIEW;
    m.getContainer().classList.toggle('labels-on', on);
    if (on) declutter(m, [...labeled.current.mine, ...labeled.current.added]);
  };
  const fitKeyRef = useRef(fitKey);
  const meRef = useRef(me);
  const shownMe = useRef(me);
  meRef.current = me;
  const clearRef = useRef(onClear);
  clearRef.current = onClear;
  const userMoveRef = useRef(onUserMove);
  userMoveRef.current = onUserMove;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(CHICAGO, 10);
    addBasemap(m);
    newLayer.current = L.layerGroup().addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', () => clearRef.current?.());
    m.on('zoomend moveend', () => updateLabelsRef.current());
    watchUserMoves(m, (b) => { movedByHand.current = true; userMoveRef.current?.(b); });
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
    // The map's box can change size without the window resizing (on phones it grows to meet the shop card).
    const sized = new ResizeObserver(() => { m.invalidateSize({ pan: false }); updateLabelsRef.current(); });
    sized.observe(el.current);
    map.current = m;
    if (boundsRef) boundsRef.current = () => visibleBounds(m);
    return () => {
      if (boundsRef) boundsRef.current = null;
      sized.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  // Claude's projected rating for each shop he hasn't scored, and for each new place.
  const guessFor = useMemo(() => {
    const cache = new Map<string, number | null>();
    return (id: string, shop: () => Parameters<typeof predictShopScore>[0]) => {
      if (!views) return null;
      if (!cache.has(id)) cache.set(id, predictShopScore(shop(), views)?.score ?? null);
      return cache.get(id)!;
    };
  }, [views]);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    labeled.current.mine = [];
    const closed = new Set(closedIds.split(',').filter(Boolean));
    for (const p of pins) {
      const selected = p.shop.shop_id === selectedShop;
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: selected ? 11 : 8,
        color: p.wishlist ? WISH_EDGE : '#2f4f2f',
        weight: p.wishlist ? 2.5 : 2,
        fillColor: p.wishlist ? WISH_YELLOW : pinColor(p.bestScore),
        fillOpacity: 1,
        className: `pin${p.wishlist ? ' pin-wishlist' : ''}${selected ? ' pin-selected' : ''}${closed.has(p.shop.shop_id) ? ' pin-closed' : ''}`,
      });
      const guess = p.wishlist || p.bestScore == null ? guessFor(p.shop.shop_id, () => p.shop) : null;
      const rating = !p.wishlist && p.bestScore != null ? { score: p.bestScore } : guess != null ? { score: guess, projected: true } : null;
      const r = selected ? 11 : 8;
      marker.bindTooltip(labelHtml(p.shop.name, rating), {
        permanent: true, direction: 'right', offset: [r + 5, 0], className: `pin-label${p.wishlist ? ' pin-label-wish' : ''}${closed.has(p.shop.shop_id) ? ' pin-label-closed' : ''}`,
      });
      // His best-scored shops get first pick of label spots, then want-to-try ones by how much he'd likely like them.
      labeled.current.mine.push({ marker, r: r + 1, priority: 100 + (rating?.projected ? rating.score - 10 : rating?.score ?? -10), keep: selected });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelect(p.shop.shop_id);
        keepClearOfCard(m, [p.lat, p.lng]);
      });
      marker.addTo(g);
      if (selected) marker.bringToFront();
    }
    const switched = fitKey !== fitKeyRef.current;
    fitKeyRef.current = fitKey;
    // "Find something new" (fitKey 'new') fits its own circle instead; an area also fits its new places once they load.
    if (pins.length && (!fitted.current || (switched && fitKey !== 'new' && fitKey !== 'detour'))) {
      // Visits around him open at his neighborhood; everything else fits all its pins.
      if (fitKey === 'all' && meRef.current) homeFit(m, meRef.current, pins);
      else fitAfterZoom(m, L.latLngBounds(pins.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { ...LABEL_ROOM, maxZoom: fitted.current ? 14 : 13, animate: !fitKey.startsWith('area:') });
      fitted.current = true;
    }
    updateLabelsRef.current();
  }, [pins, selectedShop, onSelect, fitKey, guessFor, closedIds]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    meLayer.current?.remove();
    if (me) {
      // A big blue dot with a pulsing halo, always drawn above the shop pins.
      meLayer.current = L.marker([me.lat, me.lng], {
        icon: L.divIcon({ className: 'me-dot', html: '<span class="me-halo"></span><span class="me-core"></span>', iconSize: [44, 44], iconAnchor: [22, 22], tooltipAnchor: [0, -14] }),
        zIndexOffset: 10000, keyboard: false, interactive: true, title: 'You are here',
      })
        .bindTooltip('You are here', { direction: 'top' })
        .addTo(m);
      // A new fix (from the locate button or "Near me"): zoom to you and the blocks around you.
      // A fix the map already had when it opened doesn't move it.
      // With "Find something new" on, the search circle sets the view instead.
      // The first fix after opening (and before he moves the map) frames his neighborhood's visits instead.
      if (me !== shownMe.current && !discoverRef.current && fitKeyRef.current !== 'detour') {
        if (!shownMe.current && fitKeyRef.current === 'all' && !movedByHand.current && pinsRef.current.length) homeFit(m, me, pinsRef.current);
        else m.flyTo([me.lat, me.lng], Math.max(m.getZoom(), ME_ZOOM));
      }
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
    if (!m || !discover || discover.km <= 0) return; // no circle: an area's places, not a radius search
    circleLayer.current = L.circle([discover.center.lat, discover.center.lng], {
      radius: discover.km * 1000, color: '#1a1a1a', weight: 1.5, dashArray: '6 6', fill: false, interactive: false, className: 'discover-circle',
    }).addTo(m);
    fitAfterZoom(m, circleLayer.current.getBounds(), { padding: [12, 12] });
    circleLayer.current.getElement()?.classList.toggle('discover-searching', discover.searching);
  }, [circleKey]); // redraw and refit only when the circle moves, not when places change

  useEffect(() => {
    const m = map.current;
    if (!m || !goTo) return;
    // In Detour, leave room for the start/end card on top of the map.
    fitAfterZoom(m, L.latLngBounds([goTo.south, goTo.west], [goTo.north, goTo.east]),
      routeRef.current ? { paddingTopLeft: [24, 200], paddingBottomRight: [24, 24], maxZoom: 15 } : { padding: [8, 8] });
  }, [goTo]);

  const searching = !!discover?.searching;
  useEffect(() => {
    circleLayer.current?.getElement()?.classList.toggle('discover-searching', searching);
  }, [searching, circleKey]);

  const outlineLayer = useRef<L.GeoJSON | null>(null);
  useEffect(() => {
    const m = map.current;
    outlineLayer.current?.remove();
    outlineLayer.current = null;
    if (!m || !outline) return;
    outlineLayer.current = L.geoJSON({ type: 'Feature', properties: {}, geometry: outline.geometry } as GeoJSON.Feature, {
      style: { color: '#1a1a1a', weight: 2, opacity: 0.9, fillColor: '#808080', fillOpacity: 0.15, dashArray: outline.approximate ? '6 6' : undefined, className: 'area-outline' },
      interactive: false,
    }).addTo(m);
    outlineLayer.current.bringToBack();
    // Take in the whole area, and any of its pins outside the outline.
    const b = outlineLayer.current.getBounds();
    layer.current?.eachLayer((l) => { if ('getLatLng' in l) b.extend((l as L.Marker).getLatLng()); });
    fitAfterZoom(m, b, { ...LABEL_ROOM, maxZoom: 15, animate: false });
  }, [outline]);

  const routeLayer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    const m = map.current;
    routeLayer.current?.remove();
    routeLayer.current = null;
    if (!m || !route) return;
    const g = L.layerGroup();
    const pts = route.line.map((p) => [p.lat, p.lng] as L.LatLngTuple);
    const halo = L.polyline(pts, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(g);
    const line = L.polyline(pts, { color: '#2b6de0', weight: 5, opacity: 0.9, interactive: false, className: 'detour-route' }).addTo(g);
    L.marker([route.from.lat, route.from.lng], { icon: L.divIcon({ className: 'detour-a', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false, title: 'Start' }).addTo(g);
    L.marker([route.to.lat, route.to.lng], { icon: L.divIcon({ className: 'detour-b', html: '<span></span>', iconSize: [22, 30], iconAnchor: [11, 29] }), keyboard: false, title: 'End', zIndexOffset: 900 }).addTo(g);
    g.addTo(m);
    // Under the shop pins, so they stay tappable.
    line.bringToBack();
    halo.bringToBack();
    routeLayer.current = g;
    // Leave room for the start/end card on top of the map.
    fitAfterZoom(m, line.getBounds(), { paddingTopLeft: [24, 200], paddingBottomRight: [24, 24], maxZoom: 15 });
  }, [route]);

  const newPlaces = discover?.places;
  useEffect(() => {
    const g = newLayer.current;
    if (!g) return;
    g.clearLayers();
    newMarkers.current.clear();
    labeled.current.added = [];
    const closed = new Set(closedIds.split(',').filter(Boolean));
    for (const o of newPlaces ?? []) {
      const shut = closed.has(o.id);
      const guess = guessFor(o.id, () => placeAsShop(o));
      const marker = L.marker([o.lat, o.lng], {
        icon: L.divIcon({ className: `new-pin${shut ? ' pin-closed' : ''}`, html: '<span>✦</span>', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12], tooltipAnchor: [0, 0] }),
        title: o.name, keyboard: true,
      })
        .bindTooltip(labelHtml(o.name, guess != null ? { score: guess, projected: true } : null), { permanent: true, direction: 'right', offset: [17, 0], className: `pin-label pin-label-new${shut ? ' pin-label-closed' : ''}` })
        .bindPopup(() => newPlacePopup(o, canSaveNew ? (p) => saveNewRef.current!(p) : undefined, placeInfoRef.current?.(o.id) ?? null),
          // Detour's start/end card covers the top of the map: open the popup below it.
          { autoPanPaddingTopLeft: L.point(10, routeRef.current ? 210 : 70) })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); placeRef.current?.(o.id); })
        .addTo(g);
      newMarkers.current.set(o.id, marker);
      labeled.current.added.push({ marker, r: 13, priority: guess ?? 0 });
    }
    updateLabelsRef.current();
    // In Areas mode, take in the area's new places too once they arrive.
    const m = map.current;
    if (m && fitKeyRef.current.startsWith('area:') && newPlaces?.length && !outlineLayer.current) { // the outline already framed them
      const pts: L.LatLng[] = [];
      for (const lg of [layer.current, g]) lg?.eachLayer((l) => { if ('getLatLng' in l) pts.push((l as L.Marker).getLatLng()); });
      if (pts.length) fitAfterZoom(m, L.latLngBounds(pts), { ...LABEL_ROOM, maxZoom: 15, animate: false }); // two animated fits in a row can leave pins undrawn
    }
  }, [newPlaces, canSaveNew, guessFor, closedIds]);

  useEffect(() => {
    const m = map.current;
    const marker = focusPlace ? newMarkers.current.get(focusPlace) : undefined;
    if (!m || !marker) return;
    marker.setZIndexOffset(1000).openPopup();
    if (!m.getBounds().pad(-0.1).contains(marker.getLatLng())) m.panTo(marker.getLatLng());
  }, [focusPlace, newPlaces]);

  return <div ref={el} class="map" role="region" aria-label="Map of sandwich shops" data-testid="map" />;
}

/** Extra popup content for a new place: lines under its details, and an "Add stop" link for the bottom tabs. */
export interface PlaceInfo {
  el: HTMLElement;
  minutes?: number;
  addStop?: string;
  /** Flag links under the details ("Chain?", "No sandwiches here?"): each flags the place and gives back a note. */
  flags?: { label: string; testid: string; run: () => Promise<string> }[];
}

/**
 * A new place's popup: its details, then tab buttons along its bottom edge, side by side: "Add stop" (in Detour)
 * and "Want to try" (when he can save it).
 */
function newPlacePopup(o: NewPlace, save?: (o: NewPlace) => Promise<void>, info: PlaceInfo | null = null): HTMLElement {
  const box = document.createElement('div');
  box.innerHTML = otherPopup(o);
  box.append(pickupNode(o, info?.minutes));
  if (info) box.append(info.el);
  if (info?.flags?.length) {
    const row = document.createElement('div');
    row.className = 'popup-flags';
    for (const f of info.flags) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link small popup-flag';
      b.dataset.testid = f.testid;
      b.textContent = f.label;
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        row.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        b.textContent = 'Flagging…';
        try {
          row.textContent = await f.run();
        } catch (ex) {
          row.querySelectorAll('button').forEach((x) => { x.disabled = false; });
          b.textContent = `Couldn't flag: ${(ex as Error).message}`;
        }
      });
      row.append(b);
    }
    box.append(row);
  }
  const err = document.createElement('div');
  err.className = 'small popup-error';
  const tabs = document.createElement('div');
  tabs.className = 'popup-tabs';
  if (info?.addStop) {
    const a = document.createElement('a');
    a.className = 'popup-tab popup-tab-stop';
    a.dataset.testid = 'popup-add-stop';
    a.href = info.addStop;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Add stop';
    tabs.append(a);
  }
  if (save) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'popup-tab popup-save';
    btn.dataset.testid = 'popup-save';
    btn.textContent = '＋ Want to try';
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      btn.textContent = 'Saving…';
      err.textContent = '';
      try {
        await save(o);
        btn.textContent = '✓ Added';
      } catch (ex) {
        btn.disabled = false;
        btn.textContent = '＋ Want to try';
        err.textContent = `Couldn't save: ${(ex as Error).message}`;
      }
    });
    tabs.append(btn);
  }
  if (tabs.childElementCount) box.append(err, tabs);
  return box;
}

/** Open on him: the smallest circle around him that takes in enough of his visits, or every pin if none does. */
function homeFit(m: L.Map, me: LatLng, pins: Pin[]) {
  const visits = pins.filter((p) => !p.wishlist).map((p) => ({ lat: p.lat, lng: p.lng }));
  const km = homeRadiusKm(me, visits);
  const b = km ? L.latLng(me.lat, me.lng).toBounds(km * 2000)
    : L.latLngBounds([...pins.map((p) => [p.lat, p.lng] as L.LatLngTuple), [me.lat, me.lng]]);
  fitAfterZoom(m, b, { padding: [8, 8], maxZoom: 15 });
}
