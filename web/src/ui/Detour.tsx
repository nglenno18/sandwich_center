import { Pickup, QuickFilter } from './Pickup';
import { pickupEnd, quickPickup } from '../domain/pickup';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { normalizeName, otherShopsInArea, sameName, type OtherShop } from '../domain/area';
import { openAt, type OpenState } from '../domain/hours';
import {
  areaCandidates, nearestOnLine, corridorCandidates, DETOUR_LIMITS, detourMinutes, directionsWithStop, MAX_DETOUR_MIN, routeBoxes, sortStops, STOP_MINUTES, trafficFactor,
  type DetourLimit, type DetourSort,
} from '../domain/detour';
import type { Bbox } from '../domain/area';
import { bestScoreByShop, distanceKm } from '../domain/logic';
import { boxGeometry, newPlacesInBox, type NewPlace } from '../domain/nearby';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { fetchRoute, fetchStopTimes, findPoint, TABLE_BATCH, type DriveRoute, type FoundPoint, type StopTimes } from '../data/route';
import { useChainNames } from '../data/chains';
import { fetchSandwichPlacesAlong } from '../data/osm';
import type { PlaceInfo } from './MapView';
import { DetourField, type TripInput } from './DetourField';
import { ScoreBadge } from './ScoreBadge';

/** New places are looked for this close to the route (km); his own shops use the wider corridor. */
const NEW_CORRIDOR_KM = 3.5;
const KM_TO_MI = 0.621371;
const SAVED = 'detour-trip';
/** He has to be this far (km) from where the trip started before it's planned again on its own. */
const REPLAN_KM = 2;
const REUSE_TRIP_MS = 2 * 60_000;

export interface Stop extends LatLng {
  id: string;
  name: string;
  kind: 'visited' | 'wish' | 'new';
  minutes: number;
  alongKm: number;
  /** Minutes from the start until he'd get there, to check its hours then. */
  arriveMin: number;
  /** OpenStreetMap opening_hours, when known. */
  hours?: string;
  shop?: Shop;
  place?: NewPlace;
}

export type DetourState = 'idle' | 'routing' | 'timing' | 'done' | 'error';

/** One of his shops whose name matches what he typed, so "Bari" finds his Bari Foods before asking the map. */
function matchShop(q: string, shops: Shop[]): FoundPoint | null {
  const t = q.trim().toLowerCase();
  if (t.length < 3) return null;
  const s = shops.find((x) => x.lat != null && x.lng != null && x.name.toLowerCase() === t)
    ?? shops.find((x) => x.lat != null && x.lng != null && x.name.toLowerCase().startsWith(t));
  return s ? { name: s.name, lat: s.lat!, lng: s.lng! } : null;
}

/** His own shop's hours, from the OpenStreetMap listing at its spot (same name, or right on its pin). */
function hoursFor(shop: Shop, found: OtherShop[]): string | undefined {
  if (shop.lat == null || shop.lng == null) return undefined;
  const at = { lat: shop.lat, lng: shop.lng };
  const key = normalizeName(shop.name);
  return found.find((o) => o.hours && distanceKm(at, o) < 0.2 && (sameName(key, normalizeName(o.name)) || distanceKm(at, o) < 0.03))?.hours;
}

/** Driving minutes from the start to each stop, in typical traffic: when he'd get there. */
const arrival = (fromStart: (number | null)[], factor: number) => fromStart.map((s) => (s == null ? null : Math.round((s * factor) / 60)));

/** One entry per place: OpenStreetMap and Google can both list the same shop in two neighboring boxes. */
function dedupe<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => !seen.has(x.id) && !!seen.add(x.id));
}

function lineBox(line: LatLng[], pad: number): Bbox {
  const lats = line.map((p) => p.lat), lngs = line.map((p) => p.lng);
  return { south: Math.min(...lats) - pad, north: Math.max(...lats) + pad, west: Math.min(...lngs) - pad, east: Math.max(...lngs) + pad };
}

/** Timed candidates as list entries, dropping any with no road or more than `max` extra minutes. */
function toStops(cands: (LatLng & { id: string; alongKm: number; shop?: Shop; name?: string; hours?: string })[], mins: (number | null)[], max: number,
  arrive: (number | null)[], found: OtherShop[]): Stop[] {
  const stops: Stop[] = [];
  cands.forEach((c, i) => {
    const m = mins[i];
    if (m == null || m > max) return;
    const shop = c.shop;
    stops.push({
      id: c.id, lat: c.lat, lng: c.lng, minutes: m, alongKm: c.alongKm, arriveMin: arrive[i] ?? 0,
      hours: shop ? hoursFor(shop, found) : c.hours,
      name: shop ? shop.name : c.name ?? '',
      kind: shop ? (shop.status === 'wishlist' ? 'wish' : 'visited') : 'new',
      ...(shop ? { shop } : { place: c as unknown as NewPlace }),
    });
  });
  return stops;
}

type TimingCache = Map<string, [number | null, number | null]>;
interface MapStops {
  stops: Stop[];
  busy: boolean;
  warning?: string;
  retry?: () => void;
  more?: () => void;
}

/** A snapshot of the map, independent of the route's result list. Changing the filter never starts a lookup. */
function useMapStops(box: Bbox | null, route: DriveRoute | null, from: LatLng | null, to: FoundPoint | null,
  shops: Shop[], cache: TimingCache) {
  const [result, setResult] = useState<MapStops>({ stops: [], busy: false });
  useLayoutEffect(() => {
    if (!box || !route || !from || !to) {
      setResult({ stops: [], busy: false });
      return;
    }
    const request = new AbortController();
    const { signal } = request;
    const factor = trafficFactor(new Date());
    const saved = areaCandidates(shops.flatMap((shop) => shop.lat == null || shop.lng == null ? []
      : [{ shop, id: shop.shop_id, lat: shop.lat, lng: shop.lng }]), box, from, to);
    let shown: Stop[] = [];
    const publish = (next: MapStops) => { if (!signal.aborted) setResult(next); };
    const time = async (places: OtherShop[], count: number, pending: boolean, warning?: string) => {
      if (signal.aborted) return;
      const fresh = areaCandidates(dedupe(newPlacesInBox(places, box, from, shops)), box, from, to);
      // Give saved and newly discovered places their own first batch. Later requests reuse earlier times.
      const points = [...saved.slice(0, count), ...fresh.slice(0, count)]
        .map((p) => ({ ...p, alongKm: nearestOnLine(p, route.line).alongKm }));
      const calculate = (size: number) => () => {
        publish({ stops: shown, busy: true });
        void time(places, size, false, warning);
      };
      const more = !pending && Math.max(saved.length, fresh.length) > count ? calculate(count + TABLE_BATCH) : undefined;
      const update = (times: StopTimes) => {
        shown = toStops(points, detourMinutes(route.duration, times.fromStart, times.toEnd, factor, STOP_MINUTES),
          Infinity, arrival(times.fromStart, factor), places);
      };
      try {
        const times = await fetchStopTimes(from, to, points, fetch, {
          cache, signal, onProgress: (times) => { update(times); publish({ stops: shown, busy: true }); },
        });
        update(times);
        publish({ stops: shown, busy: pending, more, warning });
      } catch {
        if (!pending) publish({ stops: shown, busy: false, warning: 'Some drive times didn’t load.', retry: calculate(count) });
      }
    };
    publish({ stops: [], busy: true });
    void (async () => {
      let preview!: (places: OtherShop[]) => void;
      const early = new Promise<OtherShop[]>((resolve) => { preview = resolve; });
      const search = fetchSandwichPlacesAlong([box], { signal, onPartial: preview })
        .catch(() => ({ failed: true, incomplete: true, places: [] }));
      if (saved.length) await time([], TABLE_BATCH, true);
      const first = await Promise.race([search, early]);
      if (Array.isArray(first)) await time(first, TABLE_BATCH, true);
      const found = await search;
      await time(found.places, TABLE_BATCH, false, found.failed ? 'New spots didn’t load.'
        : found.incomplete ? 'Some map results didn’t load.' : undefined);
    })();
    return () => request.abort();
  }, [box, route, cache]);
  return result;
}

function readSaved(): { from: FoundPoint | null; to: FoundPoint | null; area?: Bbox | null } {
  try { return JSON.parse(sessionStorage.getItem(SAVED) ?? '') as { from: FoundPoint | null; to: FoundPoint | null; area?: Bbox | null }; } catch { return { from: null, to: null }; }
}

/** The Detour tab's trip: start (his location unless he typed one), end, the route, and the shops along it. */
export function useDetour(on: boolean, me: LatLng | null, shops: Shop[]) {
  const [from, setFrom] = useState<FoundPoint | null>(() => readSaved().from);
  const [to, setTo] = useState<FoundPoint | null>(() => readSaved().to);
  const [limit, setLimit] = useState<DetourLimit>(10);
  const [quick, setQuick] = useState(false);
  useEffect(() => { if (!on) setQuick(false); }, [on]);
  const [sort, setSort] = useState<DetourSort | 'total'>('detour');
  const [state, setState] = useState<DetourState>('idle');
  const [error, setError] = useState('');
  const [route, setRoute] = useState<DriveRoute | null>(null);
  const [all, setAll] = useState<Stop[]>([]);
  /** New spots along the route: still loading (his own shops are already listed), or failed to load. */
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsFailed, setNewsFailed] = useState(false);
  const [tries, setTries] = useState(0);
  /** "Only this stretch": the map view he picked; the list and pins keep only stops inside it. */
  const [area, setArea] = useState<Bbox | null>(() => readSaved().area ?? null);
  // Spots flagged as chains or as having no sandwiches drop off the list as soon as they're flagged.
  const flagged = useChainNames();
  const shopsRef = useRef(shops);
  shopsRef.current = shops;
  useEffect(() => { sessionStorage.setItem(SAVED, JSON.stringify({ from, to, area })); }, [from, to, area]);

  // His location moves all the time, and more so on a drive. The trip starts where he was when it was planned,
  // and is planned again only when he taps Go or Retry, or has gone more than a couple of km since.
  const [here, setHere] = useState<LatLng | null>(null);
  useEffect(() => {
    if (me && (!here || distanceKm(me, here) > REPLAN_KM)) setHere(me);
  }, [me, here]);
  const start = from ?? here;
  const startKey = start ? `${start.lat},${start.lng}` : '';
  // A background refresh with the same shops should not restart any requests.
  const shopKey = useMemo(() => on ? JSON.stringify(shops.map((s) =>
    [s.shop_id, s.name, s.lat, s.lng, s.status, s.chain, s.geography])) : '', [on, shops]);
  const tripKey = on && start && to ? `${startKey}|${to.lat},${to.lng}|${tries}` : '';

  // Bind the selected view to this particular trip. Never start an old search with new endpoints.
  const times = useMemo<TimingCache>(() => new Map(), [tripKey, shopKey]);
  const [selection, setSelection] = useState<{ box: Bbox; times: TimingCache } | null>(null);
  const whole = selection?.times === times ? selection.box : null;
  const setWhole = (box: Bbox | null) => setSelection(box ? { box, times } : null);
  const [maxMinutes, setMaxMinutes] = useState('');
  useLayoutEffect(() => { setSelection(null); setMaxMinutes(''); }, [times]);
  const mapStops = useMapStops(whole, route, start, to, shops, times);

  // A stretch belongs to one trip: a new start or end clears it, a re-plan of the same trip keeps it.
  const ends = `${from?.lat},${from?.lng}|${to?.lat},${to?.lng}`;
  const lastEnds = useRef(ends);
  useEffect(() => {
    if (ends !== lastEnds.current) setArea(null);
    lastEnds.current = ends;
  }, [ends]);

  // Remember just the last complete trip in this tab. A new log, Go, Retry or rush-hour change bypasses it.
  const recent = useRef<{ key: string; shops: Shop[]; at: number; factor: number; route: DriveRoute; stops: Stop[] } | null>(null);
  useEffect(() => {
    setError('');
    setNewsFailed(false);
    setNewsLoading(false);
    if (!tripKey || !to || !start) { setRoute(null); setAll([]); setState('idle'); return; }
    const hit = recent.current;
    if (hit && hit.key === tripKey && hit.shops === shopsRef.current && Date.now() - hit.at < REUSE_TRIP_MS
      && hit.factor === trafficFactor(new Date())) {
      setRoute(hit.route);
      setAll(hit.stops);
      setState('done');
      return;
    }
    recent.current = null;
    setRoute(null);
    setAll([]);
    setState('routing');
    const a = start;
    const trip = new AbortController();
    const { signal } = trip;
    (async () => {
      try {
        const r = await fetchRoute(a, to, fetch, signal);
        if (signal.aborted) return;
        setRoute(r);
        setState('timing');
        const known = shopsRef.current;
        const factor = trafficFactor(new Date());
        const notEnds = (c: LatLng) => distanceKm(c, a) > 0.15 && distanceKm(c, to) > 0.15;
        const timed = (candidates: Parameters<typeof toStops>[0], times: StopTimes, found: OtherShop[] = []) =>
          toStops(candidates, detourMinutes(r.duration, times.fromStart, times.toEnd, factor, STOP_MINUTES),
            MAX_DETOUR_MIN, arrival(times.fromStart, factor), found);

        // Search while OSRM times saved shops. The two timing passes still use the router in sequence.
        const mine = corridorCandidates(known.filter((s) => s.lat != null && s.lng != null)
          .map((s) => ({ id: s.shop_id, lat: s.lat!, lng: s.lng!, shop: s })), r.line, 60).filter(notEnds);
        const mineRequest = fetchStopTimes(a, to, mine, fetch, {
          signal, cache: times, onProgress: (partial) => { if (!signal.aborted) setAll(timed(mine, partial)); },
        });
        let onPartial!: (places: OtherShop[]) => void;
        const partial = new Promise<OtherShop[]>((resolve) => { onPartial = resolve; });
        const search = fetchSandwichPlacesAlong(routeBoxes(r.line, 8, NEW_CORRIDOR_KM), { signal, onPartial })
          .catch(() => ({ failed: true, incomplete: true, places: [] }));
        const mineTimes = await mineRequest;
        if (signal.aborted) return;
        setAll(timed(mine, mineTimes));
        setState('done');
        setNewsLoading(true);
        try {
          const cache = times;
          const showPlaces = async (places: OtherShop[], preview: boolean) => {
            const saved = timed(mine, mineTimes, places);
            const locals = dedupe(otherShopsInArea(places.filter((o) => !o.chain), boxGeometry(lineBox(r.line, 0.05)), known))
              .map((o) => ({ ...o, km: distanceKm(a, o) }));
            const news = corridorCandidates(locals, r.line, preview ? TABLE_BATCH : 80, NEW_CORRIDOR_KM).filter(notEnds);
            const combined = (times: StopTimes) => [...saved, ...timed(news, times)];
            const times = await fetchStopTimes(a, to, news, fetch, {
              signal, cache, onProgress: (batch) => { if (!signal.aborted) setAll(combined(batch)); },
            });
            if (signal.aborted) return;
            const stops = combined(times);
            setAll(stops);
            return stops;
          };
          // Prefer the completed search if it caught up while the saved shops were being timed.
          const first = await Promise.race([search, partial]);
          if (signal.aborted) return;
          if (Array.isArray(first)) {
            // A temporary failure timing a preview needn't lose a different final list.
            await showPlaces(first, true).catch(() => {});
          }
          const found = await search;
          if (signal.aborted) return;
          if (found.failed) { setNewsFailed(true); return; }
          const stops = await showPlaces(found.places, false);
          if (stops && !found.incomplete && !signal.aborted) {
            recent.current = { key: tripKey, shops: known, at: Date.now(), factor, route: r, stops };
          }
        } catch {
          if (!signal.aborted) {
            setAll(timed(mine, mineTimes));
            setNewsFailed(true);
          }
        } finally {
          if (!signal.aborted) setNewsLoading(false);
        }
      } catch (e) {
        if (signal.aborted) return;
        trip.abort();
        setAll([]);
        setError((e as Error).message);
        setState('error');
      }
    })();
    return () => trip.abort();
  }, [tripKey, shopKey]);

  // Resolve both edits before committing either. A slow or invalid end must never route to the old end.
  const plan = async (departure: TripInput, destination: TripInput, signal: AbortSignal) => {
    const resolve = async (q: TripInput) => {
      if (typeof q !== 'string') return q;
      const point = matchShop(q, shopsRef.current) ?? await findPoint(q, fetch, signal);
      if (!point) throw new Error(`Couldn't find "${q.trim()}". Try a fuller address.`);
      return point;
    };
    if (typeof destination === 'string' && !destination.trim()) throw new Error('Enter a destination.');
    const a = typeof departure === 'string' && !departure.trim() ? null : await resolve(departure);
    if (signal.aborted) return;
    const b = await resolve(destination);
    if (signal.aborted) return;
    if (!a && me) setHere(me);
    if (a?.lat === from?.lat && a?.lng === from?.lng && b.lat === to?.lat && b.lng === to.lng) {
      setTries((n) => n + 1);
    }
    setFrom(a);
    setTo(b);
  };
  const swap = () => {
    const a = from ?? (me ? { ...me, name: 'My location' } : null);
    setFrom(to);
    setTo(a);
  };
  const available = whole ? mapStops.stops : all;
  const maximum = whole ? (maxMinutes === '' ? Infinity : Number(maxMinutes)) : limit;
  // Open or closed when he'd get there; closed ones go after the open ones (and unknowns) in either order.
  const stops = useMemo(() => {
    const now = Date.now();
    const keys = flagged.map(normalizeName).filter(Boolean);
    const hidden = (s: Stop) => s.kind === 'new' && keys.some((k) => sameName(k, normalizeName(s.name)));
    const inArea = (s: Stop) => !area || (s.lat >= area.south && s.lat <= area.north && s.lng >= area.west && s.lng <= area.east);
    const shown = sortStops(available.filter((s) => s.minutes <= maximum && (whole || inArea(s)) && !hidden(s) && (!quick || quickPickup(s.place))), sort === 'total' ? 'detour' : sort)
      .map((s) => ({ ...s, openState: openAt(s.hours, new Date(now + s.arriveMin * 60000)) }));
    if (sort === 'total') shown.sort((a, b) => pickupEnd(a.place, a.minutes) - pickupEnd(b.place, b.minutes));
    return [...shown.filter((s) => s.openState?.open !== false), ...shown.filter((s) => s.openState?.open === false)];
  }, [available, maximum, sort, area, whole, flagged, quick]);
  return {
    from, to, start, limit, setLimit, sort, setSort, quick, setQuick, error, route, stops, plan, swap, area, setArea,
    whole, setWhole, maxMinutes, setMaxMinutes, mapStops,
    retryArea: mapStops.retry ?? (() => { if (whole) setWhole({ ...whole }); }),
    state: whole ? 'done' as const : state,
    newsLoading: whole ? mapStops.busy : newsLoading,
    newsFailed: !whole && newsFailed,
    clearTo: () => setTo(null), retry: () => { if (me) setHere(me); setTries((n) => n + 1); },
  };
}

export type Detour = ReturnType<typeof useDetour>;

/** "Closed when you'd get there · opens in 20 min" / "Closes 20 min after you'd arrive", or nothing when open a while or unknown. */
function openText(o: OpenState | null | undefined): { text: string; closed: boolean; unknown?: boolean } | null {
  if (!o) return { text: 'Hours unknown', closed: false, unknown: true };
  if (!o.open) {
    const opens = o.minutes != null && o.minutes < 180 ? ` · opens in ${o.minutes < 60 ? `${o.minutes} min` : `${Math.round(o.minutes / 6) / 10} h`}` : '';
    return { text: `Closed when you'd get there${opens}`, closed: true };
  }
  if (o.minutes != null && o.minutes <= 45) return { text: `Closes ${o.minutes} min after you'd arrive`, closed: false };
  return null;
}

function OpenTag({ o }: { o: OpenState | null }) {
  const t = openText(o);
  if (!t) return null;
  if (t.unknown) return <span class="detour-open detour-unknown" data-testid="detour-hours-unknown">{t.text}</span>;
  return t.closed
    ? <span class="detour-open detour-closed" data-testid="detour-closed">{t.text}</span>
    : <span class="detour-open detour-closing">{t.text}</span>;
}

type ShownStop = Detour['stops'][number];

/** The stop shown for a shop or new place, when it's on this trip's list. */
export const stopById = (d: Detour, id: string): ShownStop | undefined => d.stops.find((s) => s.id === id);

/** On a shop's card: the minutes it adds, whether it'll be open, and Add stop. */
export function DetourCardInfo({ d, stop }: { d: Detour; stop: ShownStop }) {
  const t = openText(stop.openState);
  return (
    <div class="detour-card-info" data-testid="detour-card-info">
      <span><b>+{stop.minutes} min</b> detour</span>
      <Pickup place={stop.place} minutes={stop.minutes} />
      {t && <span class={`detour-open ${t.unknown ? 'detour-unknown' : t.closed ? 'detour-closed' : 'detour-closing'}`}>{t.text}</span>}
      {d.start && d.to && <a class="detour-add" href={directionsWithStop(d.start, d.to, stop)} target="_blank" rel="noopener noreferrer">Add stop</a>}
    </div>
  );
}

/** The same, for a new place's map popup: the lines as plain HTML, and the Add stop link for its bottom tabs. */
export function detourPopupInfo(d: Detour, stop: ShownStop, flags?: PlaceInfo['flags']): PlaceInfo {
  const box = document.createElement('div');
  box.className = 'detour-card-info';
  box.dataset.testid = 'detour-popup-info';
  const mins = document.createElement('span');
  mins.innerHTML = `<b>+${stop.minutes} min</b> detour`;
  box.append(mins);
  const t = openText(stop.openState);
  if (t) {
    const o = document.createElement('span');
    o.className = `detour-open ${t.unknown ? 'detour-unknown' : t.closed ? 'detour-closed' : 'detour-closing'}`;
    o.textContent = t.text;
    box.append(o);
  }
  return { el: box, minutes: stop.minutes, addStop: d.start && d.to ? directionsWithStop(d.start, d.to, stop) : undefined, flags };
}

/** "47–68 min", or "47 min – 1 h 8 min" once the top end passes an hour. */
const fmtRange = (lo: number, hi: number) => {
  const a = Math.round(lo / 60), b = Math.round(hi / 60);
  return b < 60 ? `${a}–${b} min` : `${fmtMin(lo)} – ${fmtMin(hi)}`;
};

const fmtMin = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

/** Start, end and the detour limit, floating on the map under the mode switch. */
export function DetourForm({ d, shops, me, locating, onLocate, searchMap, showRoute, zoomIn }: {
  searchMap: () => void; showRoute: () => void; zoomIn: boolean;
  d: Detour; shops: Shop[]; me: LatLng | null; locating: boolean; onLocate: () => void;
}) {
  const [departure, setDeparture] = useState<TripInput>(d.from ?? '');
  const [destination, setDestination] = useState<TripInput>(d.to ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Once the trip is planned the card folds to one line, so it covers less of the map. A tap opens it again.
  const [open, setOpen] = useState(!d.route);
  const committed = departure === (d.from ?? '') && destination === (d.to ?? '');
  // A previous route can arrive after he has started another edit.
  useEffect(() => { if (d.route && committed) setOpen(false); }, [d.route]);
  // Show a new start or end (a swap, a match to one of his shops), but don't wipe what he's typing on first show.
  const shown = useRef({ from: d.from, to: d.to });
  useEffect(() => {
    if (d.from !== shown.current.from) setDeparture(d.from ?? '');
    if (d.to !== shown.current.to) setDestination(d.to ?? '');
    shown.current = { from: d.from, to: d.to };
  }, [d.from, d.to]);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => () => lookup.current?.abort(), []);
  const edit = (set: (value: TripInput) => void) => (value: TripInput) => {
    lookup.current?.abort();
    setBusy(false);
    setMsg('');
    set(value);
  };
  const swap = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    if (committed) {
      d.swap();
      return;
    }
    // Swapping unfinished edits must not re-plan the previous trip or discard a chosen branch.
    setMsg('');
    setDeparture(destination);
    setDestination(departure || (me ? { ...me, name: 'My location' } : ''));
  };
  const submit = async (e: Event) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy(true);
    setMsg('');
    lookup.current?.abort();
    const request = new AbortController();
    lookup.current = request;
    try {
      await d.plan(departure, destination, request.signal);
    } catch (err) {
      if (!request.signal.aborted) setMsg((err as Error).message);
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };
  // No traffic to typical traffic, e.g. "47–68 min".
  const total = d.route ? `${fmtRange(d.route.duration, d.route.duration * trafficFactor(new Date()))} · ${Math.round(d.route.distance / 1609.344)} mi` : '';
  const chips = DETOUR_LIMITS.map((m) => (
    <button key={m} type="button" class={`chip${m === d.limit ? ' chip-on' : ''}`} aria-pressed={m === d.limit} onClick={() => d.setLimit(m)}>{m} min</button>
  ));
  if (!open && d.route && d.to) {
    return (
      <div class="detour-form detour-compact" data-testid="detour-form">
        <button type="button" class="detour-summary" onClick={() => setOpen(true)} data-testid="detour-summary" aria-label="Change start or end">
          <span class="detour-key detour-key-a" aria-hidden="true" />
          <span class="detour-summary-text">{d.from?.name ?? 'My location'} → {d.to.name}</span>
          <span class="detour-summary-edit">Edit</span>
        </button>
        <div class="detour-scope" role="radiogroup" aria-label="Search for stops">
          <label><input type="radio" name="detour-scope" checked={!d.whole} onChange={showRoute} />Along route</label>
          <label><input type="radio" name="detour-scope" checked={!!d.whole} onChange={searchMap} />Whole area</label>
        </div>
        <div class="detour-opts">
          <span class="muted detour-total" data-testid="detour-total">{total}</span>
          {d.whole ? (
            <label class="detour-max">Max
              <input aria-label="Maximum extra minutes" type="number" inputMode="numeric" min="0" placeholder="Any"
                value={d.maxMinutes} onInput={(e) => d.setMaxMinutes(e.currentTarget.validity.valid ? e.currentTarget.value : '')} />
              min
            </label>
          ) : <div class="detour-limits">{chips}</div>}
        </div>
        {zoomIn && <p role="alert" class="detour-msg small">Zoom in to search the whole area.</p>}
      </div>
    );
  }
  return (
    <form class="detour-form" onSubmit={submit} data-testid="detour-form"
      onMouseDown={(e) => {
        // Keep the form above the keyboard until the chosen button receives its click.
        if ((e.target as Element).closest('button') && e.currentTarget.querySelector('.detour-results')) e.preventDefault();
      }}>
      <DetourField field="from" shops={shops} value={departure} onChange={edit(setDeparture)}
        placeholder={me ? 'My location' : locating ? 'Finding you…' : 'Start'}>
        {!departure && !me && <button type="button" class="link small" onClick={onLocate}>Use my location</button>}
      </DetourField>
      <button type="button" class="detour-swap" onClick={swap} title="Swap start and end" aria-label="Swap start and end"
        disabled={busy || !destination || (!departure && !me)}>⇅</button>
      <DetourField field="to" shops={shops} value={destination} onChange={edit(setDestination)}
        placeholder="Where to?" />
      <div class="detour-opts">
        <span class="small">Up to</span>
        {chips}
        <button type="submit" class="button detour-go" disabled={busy} data-testid="detour-go">{busy ? '…' : 'Go'}</button>
      </div>
      {total && committed && <div class="muted small detour-total" data-testid="detour-total">{total}</div>}
      {msg && <p class="small detour-msg" role="alert">{msg}</p>}
    </form>
  );
}

/** On the map: what the trip is doing, and a plain warning with Retry when new spots failed to load. */
export function DetourMapStatus({ d }: { d: Detour }) {
  let body;
  if (d.state === 'routing' || d.state === 'timing') body = <><span class="spinner" aria-hidden="true" />{d.state === 'routing' ? 'Finding the route…' : 'Finding shops along the way…'}</>;
  else if (d.state === 'error') body = <>Couldn't plan the trip. <button type="button" class="link" onClick={d.retry}>Retry</button></>;
  else if (d.whole && d.newsLoading) body = <><span class="spinner" aria-hidden="true" />Searching this area…</>;
  else if (d.whole && d.mapStops.warning) body = <>{d.mapStops.warning} <button type="button" class="link" onClick={d.retryArea}>Retry</button></>;
  else if (d.state === 'done' && d.newsLoading) body = <><span class="spinner" aria-hidden="true" />Finding new spots along the way…</>;
  else if (d.state === 'done' && d.newsFailed) body = <>⚠ New spots didn't load. <button type="button" class="link" onClick={d.retry}>Retry</button></>;
  else return null;
  // The big box in the middle of the map, like New mode's, while the route or its shops are loading.
  const busy = d.state === 'routing' ? 'Finding the route…' : d.state === 'timing' && !d.stops.length ? 'Finding shops along the way…' : '';
  return (
    <>
      {busy && (
        <div class="map-busy" data-testid="detour-busy" aria-hidden="true">
          <span class="spinner spinner-lg" />
          <span>{busy}</span>
        </div>
      )}
      <div class={`map-status${d.state === 'error' || (d.whole && d.mapStops.warning) || (d.state === 'done' && d.newsFailed) ? ' map-status-warn' : ''}`} role="status" aria-live="polite" data-testid="detour-map-status">{body}</div>
    </>
  );
}

/** The shops along the way, with the extra minutes each one adds. */
export function DetourList({ d, views, selectedShop, focusPlace, onShop, onPlace }: {
  d: Detour; views: SandwichView[]; selectedShop: string | null; focusPlace: string | null;
  onShop: (id: string) => void; onPlace: (id: string) => void;
}) {
  const best = useMemo(() => bestScoreByShop(views), [views]);
  if (!d.to) {
    return (
      <section class="detour-list" data-testid="detour-list">
        <h2>Detour</h2>
        <p class="muted small">Type where you're headed above. You'll see your want-to-try shops, places you've been and new sandwich spots near the drive, with how many minutes each adds.</p>
      </section>
    );
  }
  const end = d.to;
  const start = d.start;
  const closedCount = d.stops.filter((s) => s.openState?.open === false).length;
  return (
    <section class="detour-list" data-testid="detour-list">
      <div class="detour-head">
        <h2>
          {d.state === 'done' ? `${d.stops.length} stop${d.stops.length === 1 ? '' : 's'} ${d.whole ? 'in this area' : d.area ? 'in this stretch' : 'on the way'}` : 'Stops on the way'}
          {d.state === 'done' && closedCount > 0 && <small class="detour-closed-count" data-testid="detour-closed-count">{closedCount} closed when you'd get there</small>}
        </h2>
        <div class="segmented" role="group" aria-label="Order stops">
          <button type="button" class={d.sort === 'detour' ? 'on' : undefined} aria-pressed={d.sort === 'detour'} onClick={() => d.setSort('detour')}>Shortest</button>
          <button type="button" class={d.sort === 'route' ? 'on' : undefined} aria-pressed={d.sort === 'route'} onClick={() => d.setSort('route')}>Route order</button>
          <button type="button" class={d.sort === 'total' ? 'on' : undefined} aria-pressed={d.sort === 'total'} onClick={() => d.setSort('total')}>Total time</button>
        </div>
      </div>
      <QuickFilter active={d.quick} toggle={() => d.setQuick(!d.quick)} />
      {d.quick && d.state === 'done' && !d.newsLoading && !d.stops.length && <p>No quick stops found. Clear Quick pickup to see other options.</p>}
      {d.area && (
        <p class="detour-stretch small" data-testid="detour-stretch">
          Only stops in the map view you picked, up to {d.limit} min off the route.{' '}
          <button type="button" class="link" onClick={() => d.setArea(null)} data-testid="detour-stretch-clear">Show the whole route</button>
        </p>
      )}
      {!start && <p class="muted small">Turn on location, or type a start above.</p>}
      {d.state === 'routing' && <p class="muted small" role="status"><span class="spinner" aria-hidden="true" /> Finding the route…</p>}
      {d.state === 'timing' && <p class="muted small" role="status"><span class="spinner" aria-hidden="true" /> Timing the shops near the route…</p>}
      {d.state === 'error' && <p class="small" role="alert">Couldn't plan the trip: {d.error} <button type="button" class="link" onClick={d.retry}>Retry</button></p>}
      {d.state === 'done' && d.newsLoading && <p class="muted small" role="status" data-testid="detour-news-loading"><span class="spinner" aria-hidden="true" /> {d.whole ? 'Finding shops and calculating extra time…' : 'Finding new spots along the way…'}</p>}
      {d.whole && d.mapStops.more && (
        <p class="muted small">More shops are waiting for drive times. The list and pins show timed stops so far.</p>
      )}
      {!d.quick && d.whole && !d.newsLoading && !d.stops.length && !d.mapStops.more && !d.mapStops.warning && (
        <p class="muted small">{d.maxMinutes ? 'No stops within that limit. Clear Max to see all times.' : 'No stops found here. Move the map and search again.'}</p>
      )}
      {d.whole && d.mapStops.warning && (
        <div class="detour-warn" role="alert">{d.mapStops.warning}
          <button type="button" class="link" onClick={d.retryArea}>Retry</button>
        </div>
      )}
      {!d.quick && !d.whole && d.state === 'done' && !d.newsLoading && !d.stops.length && <p class="muted small">Nothing within {d.limit} minutes of the route{d.area ? ' in this stretch' : ''}. Try a longer detour{d.area ? ' or a bigger map view' : ''}.</p>}
      {d.state === 'done' && !d.newsLoading && d.newsFailed && (
        <div class="detour-warn" role="alert" data-testid="detour-news-failed">
          <strong>New spots didn't load.</strong>{' '}
          The map servers didn't answer in time, so only your own shops are listed.
          <button type="button" class="button detour-retry" onClick={d.retry}>Retry</button>
        </div>
      )}
      {(d.state === 'done' || d.state === 'timing') && d.stops.length > 0 && (
        <ol class={`detour-stops${d.sort === 'route' ? ' detour-trip' : ''}`}>
          {d.sort === 'route' && <li class="detour-end"><span class="detour-key detour-key-a" aria-hidden="true" />Start · {d.from?.name ?? 'My location'}</li>}
          {d.stops.map((s) => {
            const on = s.shop ? s.shop.shop_id === selectedShop : s.id === focusPlace;
            const score = s.kind === 'visited' && s.shop ? best.get(s.shop.shop_id) ?? null : null;
            const where = s.shop ? [s.shop.geography, s.shop.chain === 'chain' ? 'chain' : ''].filter(Boolean).join(' · ') : s.place?.kind ?? '';
            return (
              <li key={s.id} class={`detour-stop${on ? ' detour-stop-on' : ''}${s.openState?.open === false ? ' detour-stop-closed' : ''}`} data-testid="detour-stop">
                {d.sort === 'route' && <span class={`detour-dot detour-dot-${s.kind}`} aria-hidden="true" />}
                <button type="button" class="detour-pick" onClick={() => (s.shop ? onShop(s.shop.shop_id) : onPlace(s.id))}>
                  {d.sort !== 'route'
                    ? <span class="detour-plus"><b>+{s.minutes}</b><small>min detour</small></span>
                    : <span class="detour-mile muted">mi {Math.max(0, Math.round(s.alongKm * KM_TO_MI))}</span>}
                  <span class="detour-name">
                    <b>{s.name}</b>
                    <span class="muted small">
                      <span class={`detour-tag detour-tag-${s.kind}`}>{s.kind === 'visited' ? 'Visited' : s.kind === 'wish' ? 'Want to try' : '✦ New'}</span>
                      {where}
                    </span>
                    {d.whole && <span class="muted small">{s.minutes - STOP_MINUTES} min driving + {STOP_MINUTES} min stop</span>}
                    <Pickup place={s.place} minutes={s.minutes} />
                    <OpenTag o={s.openState} />
                  </span>
                </button>
                {d.sort === 'route' && <span class="detour-badge">+{s.minutes} min</span>}
                {score != null && <ScoreBadge score={score} />}
                {start && <a class="detour-add" href={directionsWithStop(start, end, s)} target="_blank" rel="noopener noreferrer" title="Open in Google Maps with this stop on the way">Add stop</a>}
              </li>
            );
          })}
          {d.sort === 'route' && <li class="detour-end"><span class="detour-key detour-key-b" aria-hidden="true" />End · {end.name}</li>}
        </ol>
      )}
      {d.whole && d.mapStops.more && (
        <button type="button" class="button button-secondary detour-more" onClick={d.mapStops.more}>Calculate more stops</button>
      )}
      <p class="muted small detour-credit">Driving times from <a href="https://project-osrm.org/" target="_blank" rel="noopener noreferrer">OSRM</a> and OpenStreetMap, scaled for typical traffic (not live) and with {STOP_MINUTES} min added per stop for pulling off and getting back on.</p>
    </section>
  );
}
