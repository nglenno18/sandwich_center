import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { otherShopsInArea } from '../domain/area';
import {
  corridorCandidates, DETOUR_LIMITS, detourMinutes, directionsWithStop, MAX_DETOUR_MIN, sortStops, thinLine,
  type DetourLimit, type DetourSort,
} from '../domain/detour';
import { bestScoreByShop, distanceKm } from '../domain/logic';
import { boxGeometry, type NewPlace } from '../domain/nearby';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { fetchPlacesAlong, fetchRoute, fetchStopTimes, findPoint, type DriveRoute, type FoundPoint } from '../data/route';
import { ScoreBadge } from './ScoreBadge';

/** New places are looked for this close to the route (km); his own shops use the wider corridor. */
const NEW_CORRIDOR_KM = 2.5;
const KM_TO_MI = 0.621371;
const SAVED = 'detour-trip';

export interface Stop extends LatLng {
  id: string;
  name: string;
  kind: 'visited' | 'wish' | 'new';
  minutes: number;
  alongKm: number;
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

function readSaved(): { from: FoundPoint | null; to: FoundPoint | null } {
  try { return JSON.parse(sessionStorage.getItem(SAVED) ?? '') as { from: FoundPoint | null; to: FoundPoint | null }; } catch { return { from: null, to: null }; }
}

/** The Detour tab's trip: start (his location unless he typed one), end, the route, and the shops along it. */
export function useDetour(on: boolean, me: LatLng | null, shops: Shop[]) {
  const [from, setFrom] = useState<FoundPoint | null>(() => readSaved().from);
  const [to, setTo] = useState<FoundPoint | null>(() => readSaved().to);
  const [limit, setLimit] = useState<DetourLimit>(10);
  const [sort, setSort] = useState<DetourSort>('detour');
  const [state, setState] = useState<DetourState>('idle');
  const [error, setError] = useState('');
  const [route, setRoute] = useState<DriveRoute | null>(null);
  const [all, setAll] = useState<Stop[]>([]);
  const [newsMissing, setNewsMissing] = useState(false);
  const [tries, setTries] = useState(0);
  const shopsRef = useRef(shops);
  shopsRef.current = shops;
  useEffect(() => { sessionStorage.setItem(SAVED, JSON.stringify({ from, to })); }, [from, to]);

  // His location moves a little all the time; only a move of a few hundred meters asks for a new route.
  const start = from ?? me;
  const startKey = start ? `${start.lat.toFixed(3)},${start.lng.toFixed(3)}` : '';
  const startRef = useRef(start);
  startRef.current = start;
  const tripKey = on && start && to ? `${startKey}|${to.lat},${to.lng}|${tries}` : '';

  useEffect(() => {
    if (!tripKey || !to) { setRoute(null); setAll([]); setState('idle'); return; }
    const a = startRef.current!;
    let live = true;
    (async () => {
      setState('routing');
      setError('');
      setNewsMissing(false);
      try {
        const r = await fetchRoute(a, to);
        if (!live) return;
        setRoute(r);
        setAll([]);
        setState('timing');
        const known = shopsRef.current;
        const mine = corridorCandidates(known.filter((s) => s.lat != null && s.lng != null)
          .map((s) => ({ id: s.shop_id, lat: s.lat!, lng: s.lng!, shop: s })), r.line, 60);
        // New local places close to the route; the search runs on a thinned line, and failing it only drops them.
        let news: ReturnType<typeof corridorCandidates<NewPlace & { id: string }>> = [];
        try {
          const found = await fetchPlacesAlong(thinLine(r.line, 50), NEW_CORRIDOR_KM);
          const lats = r.line.map((p) => p.lat), lngs = r.line.map((p) => p.lng);
          const pad = 0.05;
          const box = boxGeometry({ south: Math.min(...lats) - pad, north: Math.max(...lats) + pad, west: Math.min(...lngs) - pad, east: Math.max(...lngs) + pad });
          const locals = otherShopsInArea(found.filter((o) => !o.chain), box, known).map((o) => ({ ...o, km: distanceKm(a, o) }));
          news = corridorCandidates(locals, r.line, 40, NEW_CORRIDOR_KM);
        } catch {
          if (live) setNewsMissing(true);
        }
        if (!live) return;
        // The start and end themselves aren't detours.
        const cands = [...mine, ...news].filter((c) => distanceKm(c, a) > 0.15 && distanceKm(c, to) > 0.15);
        const times = await fetchStopTimes(a, to, cands);
        if (!live) return;
        const mins = detourMinutes(r.duration, times.fromStart, times.toEnd);
        const stops: Stop[] = [];
        cands.forEach((c, i) => {
          const m = mins[i];
          if (m == null || m > MAX_DETOUR_MIN) return;
          const shop = 'shop' in c ? c.shop : undefined;
          stops.push({
            id: c.id, lat: c.lat, lng: c.lng, minutes: m, alongKm: c.alongKm,
            name: shop ? shop.name : (c as unknown as NewPlace).name,
            kind: shop ? (shop.status === 'wishlist' ? 'wish' : 'visited') : 'new',
            ...(shop ? { shop } : { place: c as unknown as NewPlace }),
          });
        });
        setAll(stops);
        setState('done');
      } catch (e) {
        if (!live) return;
        setError((e as Error).message);
        setState('error');
      }
    })();
    return () => { live = false; };
  }, [tripKey]);

  /** Set the start or end from what he typed: one of his shops, else a map search. Empty start = his location. */
  const place = async (which: 'from' | 'to', q: string): Promise<string | null> => {
    if (which === 'from' && !q.trim()) { setFrom(null); return null; }
    try {
      const p = matchShop(q, shopsRef.current) ?? await findPoint(q);
      if (!p) return `Couldn't find "${q.trim()}". Try a fuller address.`;
      (which === 'from' ? setFrom : setTo)(p);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  const swap = () => {
    const a = from ?? (me ? { ...me, name: 'My location' } : null);
    setFrom(to);
    setTo(a);
  };
  const stops = useMemo(() => sortStops(all.filter((s) => s.minutes <= limit), sort), [all, limit, sort]);
  return {
    from, to, start, limit, setLimit, sort, setSort, state, error, route, stops, newsMissing, place, swap,
    clearTo: () => setTo(null), retry: () => setTries((n) => n + 1),
  };
}

export type Detour = ReturnType<typeof useDetour>;

const fmtMin = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

/** Start, end and the detour limit, floating on the map under the mode switch. */
export function DetourForm({ d, me, locating, onLocate }: { d: Detour; me: LatLng | null; locating: boolean; onLocate: () => void }) {
  const [fromText, setFromText] = useState(d.from?.name ?? '');
  const [toText, setToText] = useState(d.to?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Show a new start or end (a swap, a match to one of his shops), but don't wipe what he's typing on first show.
  const shown = useRef({ from: d.from, to: d.to });
  useEffect(() => {
    if (d.from !== shown.current.from) setFromText(d.from?.name ?? '');
    if (d.to !== shown.current.to) setToText(d.to?.name ?? '');
    shown.current = { from: d.from, to: d.to };
  }, [d.from, d.to]);
  const submit = async (e: Event) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setBusy(true);
    setMsg('');
    const problems = [];
    if (fromText !== (d.from?.name ?? '')) problems.push(await d.place('from', fromText));
    if (toText.trim() && toText !== (d.to?.name ?? '')) problems.push(await d.place('to', toText));
    setMsg(problems.filter(Boolean).join(' '));
    setBusy(false);
  };
  const total = d.route ? `${fmtMin(d.route.duration)} · ${Math.round(d.route.distance / 1609.344)} mi` : '';
  return (
    <form class="detour-form" onSubmit={submit} data-testid="detour-form">
      <label class="detour-row">
        <span class="detour-key detour-key-a" aria-hidden="true" />
        <span class="sr-only">Start</span>
        <input type="text" value={fromText} onInput={(e) => setFromText((e.target as HTMLInputElement).value)}
          placeholder={me ? 'My location' : locating ? 'Finding you…' : 'Start: address or place'} enterKeyHint="go" data-testid="detour-from" />
        {!d.from && !me && <button type="button" class="link small" onClick={onLocate}>Use my location</button>}
      </label>
      <button type="button" class="detour-swap" onClick={d.swap} title="Swap start and end" aria-label="Swap start and end" disabled={!d.to}>⇅</button>
      <label class="detour-row">
        <span class="detour-key detour-key-b" aria-hidden="true" />
        <span class="sr-only">End</span>
        <input type="text" value={toText} onInput={(e) => setToText((e.target as HTMLInputElement).value)}
          placeholder="Where to? Address or place" enterKeyHint="go" data-testid="detour-to" />
        {total && <span class="muted small detour-total" data-testid="detour-total">{total}</span>}
      </label>
      <div class="detour-opts">
        <span class="small">Up to</span>
        {DETOUR_LIMITS.map((m) => (
          <button key={m} type="button" class={`chip${m === d.limit ? ' chip-on' : ''}`} aria-pressed={m === d.limit} onClick={() => d.setLimit(m)}>{m} min</button>
        ))}
        <button type="submit" class="button detour-go" disabled={busy} data-testid="detour-go">{busy ? '…' : 'Go'}</button>
      </div>
      {msg && <p class="small detour-msg" role="alert">{msg}</p>}
    </form>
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
  return (
    <section class="detour-list" data-testid="detour-list">
      <div class="detour-head">
        <h2>{d.state === 'done' ? `${d.stops.length} stop${d.stops.length === 1 ? '' : 's'} on the way` : 'Stops on the way'}</h2>
        <div class="segmented" role="group" aria-label="Order stops">
          <button type="button" class={d.sort === 'detour' ? 'on' : undefined} aria-pressed={d.sort === 'detour'} onClick={() => d.setSort('detour')}>Shortest</button>
          <button type="button" class={d.sort === 'route' ? 'on' : undefined} aria-pressed={d.sort === 'route'} onClick={() => d.setSort('route')}>Along route</button>
        </div>
      </div>
      {!start && <p class="muted small">Turn on location, or type a start above.</p>}
      {d.state === 'routing' && <p class="muted small" role="status"><span class="spinner" aria-hidden="true" /> Finding the route…</p>}
      {d.state === 'timing' && <p class="muted small" role="status"><span class="spinner" aria-hidden="true" /> Timing the shops near the route…</p>}
      {d.state === 'error' && <p class="small" role="alert">Couldn't plan the trip: {d.error} <button type="button" class="link" onClick={d.retry}>Retry</button></p>}
      {d.state === 'done' && !d.stops.length && <p class="muted small">Nothing within {d.limit} minutes of the route. Try a longer detour.</p>}
      {d.newsMissing && d.state === 'done' && <p class="muted small">New spots couldn't load this time; showing your own shops. <button type="button" class="link" onClick={d.retry}>Retry</button></p>}
      {d.state === 'done' && d.stops.length > 0 && (
        <ol class={`detour-stops${d.sort === 'route' ? ' detour-trip' : ''}`}>
          {d.sort === 'route' && <li class="detour-end"><span class="detour-key detour-key-a" aria-hidden="true" />Start · {d.from?.name ?? 'My location'}</li>}
          {d.stops.map((s) => {
            const on = s.shop ? s.shop.shop_id === selectedShop : s.id === focusPlace;
            const score = s.kind === 'visited' && s.shop ? best.get(s.shop.shop_id) ?? null : null;
            const where = s.shop ? [s.shop.geography, s.shop.chain === 'chain' ? 'chain' : ''].filter(Boolean).join(' · ') : s.place?.kind ?? '';
            return (
              <li key={s.id} class={`detour-stop${on ? ' detour-stop-on' : ''}`} data-testid="detour-stop">
                {d.sort === 'route' && <span class={`detour-dot detour-dot-${s.kind}`} aria-hidden="true" />}
                <button type="button" class="detour-pick" onClick={() => (s.shop ? onShop(s.shop.shop_id) : onPlace(s.id))}>
                  {d.sort === 'detour'
                    ? <span class="detour-plus"><b>+{s.minutes}</b><small>min</small></span>
                    : <span class="detour-mile muted">mi {Math.max(0, Math.round(s.alongKm * KM_TO_MI))}</span>}
                  <span class="detour-name">
                    <b>{s.name}</b>
                    <span class="muted small">
                      <span class={`detour-tag detour-tag-${s.kind}`}>{s.kind === 'visited' ? 'Visited' : s.kind === 'wish' ? 'Want to try' : '✦ New'}</span>
                      {where}
                    </span>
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
      <p class="muted small detour-credit">Driving times from <a href="https://project-osrm.org/" target="_blank" rel="noopener noreferrer">OSRM</a> and OpenStreetMap, without traffic.</p>
    </section>
  );
}
