import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { API_URL, loadDataset, MEMBER_API, memberCacheKey, parseDataset, type Cached } from './data/api';
import { lastRole, useAuth } from './data/auth';
import { resizePhoto } from './data/photo';
import { postWrite, WriteError } from './data/write';
import { hideChainLocally, refreshChains, unhideChainLocally } from './data/chains';
import type { ChainFlag, GeocodeResult, SaveVisitResult, ShopInput, WriteRequest } from './domain/api-types';
import {
  applyFilters, buildViews, emptyFilters, groupViews, mapPins, sortViews, type Filters, type GroupBy, type SortBy,
} from './domain/logic';
import type { LatLng, Visit } from './domain/types';
import { repeatPayload } from './domain/repeats';
import { moveTo, rankedOrder, rankMap } from './domain/rank';
import { dropChoice, snapToHalves, toVisitScores, withScores, type DropChoice } from './domain/rescore';
import { ScoreChoice } from './ui/ScoreChoice';
import { readLocalOrder, readPendingScores, writeLocalOrder, writePendingScores } from './data/ranking';
import { CardList } from './ui/CardList';
import { Detail } from './ui/Detail';
import { DrillPage } from './ui/Drill';
import { FilterBar } from './ui/Filters';
import { MapView } from './ui/MapView';
import { href, useRestoreListScroll, useRoute } from './ui/route';
import { AccountMenu } from './ui/AccountMenu';
import { SavingNotice } from './ui/SavingNotice';
import { Review } from './ui/Review';
import { SandwichForm } from './ui/SandwichForm';
import { GoogleButton } from './ui/SignIn';
import { DemoBanner } from './ui/DemoBanner';
import { Welcome } from './ui/Welcome';
import { ListPeek } from './ui/ListPeek';
import { findPlace, findShopsByName } from './data/osm';
import { ShopPage } from './ui/ShopPage';
import { ShopCard, shopSandwiches } from './ui/ShopCard';
import { MapModes, type MapMode } from './ui/MapModes';
import { Stats } from './ui/Stats';
import { DetourCardInfo, DetourForm, DetourList, DetourMapStatus, detourPopupInfo, stopById, useDetour } from './ui/Detour';
import { VisitForm, type Writer } from './ui/VisitForm';
import { AddShop } from './ui/Wishlist';
import { WishShopList } from './ui/ShopList';
import { AreaContents, AreaPills } from './ui/AreaPanel';
import { useArea } from './ui/Drill';
import { areaList, type AreaSort } from './domain/areaList';
import { otherShopsInArea, pointInArea, type Bbox } from './domain/area';
import { distanceKm } from './domain/logic';
import { AreaMapStatus, chainNote, DiscoverMapStatus, DiscoverPanel, pickDiscover, useDiscover, wishlistShop } from './ui/Discover';
import { boxCenter, MI_TO_KM, namedPlaces, snapCenter, wishlistInBox, wishlistNear, type NewPlace, type RadiusMi } from './domain/nearby';

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));

export function App() {
  const route = useRoute();
  const [data, setData] = useState<Cached | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [sortBy, setSortBy] = useState<SortBy>('score');
  const [me, setMe] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [selectedShop, setSelectedShop] = useState<string | null>(null);
  /** What the home map shows: everything (per the filters), only want-to-try shops, or "Find something new". */
  // Detour survives the page reloading (a phone browser often reloads it after a visit to a shop's website).
  const [mapMode, setMapMode] = useState<MapMode>(() => (sessionStorage.getItem('map-mode') === 'detour' ? 'detour' : 'all'));
  useEffect(() => { sessionStorage.setItem('map-mode', mapMode); }, [mapMode]);
  // The Areas page (from Stats) is the home map in Areas mode, without the mode switch.
  const areasPage = route.name === 'areas';
  const mode: MapMode = areasPage ? 'area' : mapMode;
  const discoverOn = mode === 'new';
  // "Search this area": the last map view he panned or zoomed to, and the one he asked to search.
  const [viewBox, setViewBox] = useState<Bbox | null>(null);
  const [searchBox, setSearchBox] = useState<Bbox | null>(null);
  /** A place he typed in New mode: the map flies there, and the label names it in the list's status. */
  const [goTo, setGoTo] = useState<{ name: string; box: Bbox } | null>(null);
  /** Shops he looked up by name in New mode. */
  const [named, setNamed] = useState<{ q: string; places: NewPlace[] } | null>(null);
  const [miles, setMiles] = useState<RadiusMi>(1);
  const [focusPlace, setFocusPlace] = useState<string | null>(null);
  const auth = useAuth();
  // Signed out (or the owner): the owner's log from his Google Sheet. Anyone else signed in: their own log.
  const member = auth.status === 'member';
  const canEdit = auth.status === 'owner' || member;
  const apiUrl = member ? MEMBER_API : API_URL;
  const memberToken = member ? auth.session?.token ?? '' : '';
  const memberEmail = member ? auth.session?.email ?? '' : '';
  // Still checking a member's sign-in: wait rather than flash the owner's sandwiches.
  const waiting = auth.status === 'checking' && lastRole() === 'member';
  const { expire } = auth;

  const reload = useCallback(() => {
    if (waiting) return;
    const done = (c: Cached) => { setData(c); setError(null); };
    if (!memberToken) { loadDataset(done, (e) => setError(e.message)); return; }
    loadDataset(done, (e) => setError(e.message), {
      cacheKey: memberCacheKey(memberEmail),
      fetchFresh: async () => {
        try {
          return parseDataset(await postWrite({ action: 'all' } as unknown as WriteRequest, memberToken, MEMBER_API));
        } catch (e) {
          if (e instanceof WriteError && e.code === 'auth') expire();
          throw e;
        }
      },
    });
  }, [waiting, memberToken, memberEmail, expire]);
  // Whose log is showing changed (signed in or out): start from that log, not the last one.
  const whose = waiting ? 'wait' : memberEmail || 'owner';
  const shownFor = useRef(whose);
  useEffect(() => {
    if (shownFor.current !== whose) { shownFor.current = whose; setData(null); }
    reload();
  }, [reload, whose]);

  /** Get the current position; the map zooms to it. "Near me" also sorts the list by distance. */
  const locate = useCallback((sortByDistance: boolean) => {
    if (!navigator.geolocation) { setError('Location is not available in this browser.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }); if (sortByDistance) setSortBy('distance'); setLocating(false); },
      () => { setError('Could not get your location.'); setLocating(false); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, []);
  const nearMe = useCallback(() => locate(true), [locate]);
  // Show his blue dot from the start: look him up quietly on open, unless he has turned location off for the site.
  useEffect(() => {
    if (!navigator.geolocation) return;
    const quiet = () => navigator.geolocation.getCurrentPosition(
      (pos) => setMe((cur) => cur ?? { lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((st) => { if (st.state !== 'denied') quiet(); }, quiet);
    } else quiet();
  }, []);
  const locateOnMap = useCallback(() => locate(false), [locate]);

  const write = useCallback(async <T,>(req: WriteRequest): Promise<T> => {
    if (!auth.session) throw new WriteError('Sign in first', 'auth');
    try {
      return await postWrite<T>(req, auth.session.token, apiUrl);
    } catch (e) {
      if (e instanceof WriteError && e.code === 'auth') auth.expire();
      throw e;
    }
  }, [auth, apiUrl]);

  // Chain flags live in the owner's Sheet for everyone, so they go to the Apps Script whoever is signed in.
  useEffect(() => { void refreshChains(); }, []);
  const chainWrite = useCallback(async <T,>(req: WriteRequest): Promise<T> => {
    if (!auth.session) throw new WriteError('Sign in with Google first', 'auth');
    return postWrite<T>(req, auth.session.token, API_URL);
  }, [auth]);
  const flagChain = useCallback(async (name: string): Promise<ChainFlag['status']> => {
    hideChainLocally(name);
    try {
      const { status } = await chainWrite<{ status: ChainFlag['status'] }>({ action: 'flagChain', data: { name } });
      if (status === 'approved') await refreshChains();
      if (status === 'rejected') unhideChainLocally(name);
      return status;
    } catch (e) {
      unhideChainLocally(name);
      throw e;
    }
  }, [chainWrite]);
  const loadChainFlags = useCallback(async () => (await chainWrite<{ chains: ChainFlag[] }>({ action: 'chains' })).chains, [chainWrite]);
  const reviewChain = useCallback(async (f: ChainFlag, approve: boolean) => {
    await chainWrite({ action: 'reviewChain', data: { chain_id: f.chain_id, approve } });
    if (!approve) unhideChainLocally(f.name);
    await refreshChains();
  }, [chainWrite]);
  const chainProps = canEdit && API_URL
    ? { onFlagChain: flagChain, chainReview: auth.status === 'owner' ? { load: loadChainFlags, review: reviewChain } : undefined }
    : {};

  const writer: Writer = useMemo(() => ({
    saveVisit: (data) => write<SaveVisitResult>({ action: 'saveVisit', data }),
    uploadPhoto: async (file) => (await write<{ photo_id: string }>({ action: 'uploadPhoto', data: await resizePhoto(file) })).photo_id,
    geocode: (query) => write<GeocodeResult>({ action: 'geocode', data: { query } }),
  }), [write]);

  const afterSave = useCallback((r: SaveVisitResult) => {
    reload();
    location.hash = href({ name: 'sandwich', id: r.sandwich_id });
  }, [reload]);

  /** "+1" on a visit: a new visit on the picked date, repeating it exactly. */
  const hadAgain = useCallback(async (v: Visit, date: string) => {
    await write({ action: 'saveVisit', data: repeatPayload(v, date) });
    reload();
  }, [write, reload]);

  const addShop = useCallback(async (s: ShopInput) => {
    await write({ action: 'saveShop', data: s });
    reload();
  }, [write, reload]);

  const views = useMemo(() => (data ? buildViews(data.data) : []), [data]);
  const filtered = useMemo(() => applyFilters(views, filters), [views, filters]);
  // Scores are half points; dragging within a score just reorders (his order is kept as each sandwich's rank),
  // and landing next to a different score asks which score it gets. Anything not yet in the Sheet is kept on this
  // device: new scores (visit id → score) and the order.
  const [pending, setPending] = useState<Record<string, number>>(() => readPendingScores());
  const [localOrder, setLocalOrder] = useState<string[] | null>(() => readLocalOrder());
  const [rankNote, setRankNote] = useState('');
  const pendingAtStart = useRef(Object.keys(pending).length || localOrder ? { scores: pending, order: localOrder } : null);
  /** Cards he dragged this session: where each was and where it is now (gone on refresh). */
  const [moves, setMoves] = useState<Map<string, { from: number; to: number }>>(new Map());
  /** A drop that needs his answer: which score it should have. */
  const [asking, setAsking] = useState<{ id: string; name: string; order: string[]; choice: DropChoice; from: number; to: number } | null>(null);
  const rank = useMemo(() => rankMap(views, localOrder), [views, localOrder]);
  const scoredViews = useMemo(() => withScores(views, pending), [views, pending]);
  const filteredScored = useMemo(() => withScores(filtered, pending), [filtered, pending]);
  /** Each scored sandwich's place in his overall ranking (1 = best), shown on the map's shop cards. */
  const overallRank = useMemo(() => new Map(sortViews(scoredViews, 'score', null, rank)
    .filter((v) => v.score != null).map((v, i) => [v.sandwich.sandwich_id, i + 1] as const)), [scoredViews, rank]);
  const saveScores = useCallback(async (scores: Record<string, number>, order: string[]) => {
    pendingAtStart.current = null;
    setPending((p) => { const n = { ...p, ...scores }; writePendingScores(n); return n; });
    setLocalOrder(order);
    writeLocalOrder(order);
    setRankNote('');
    try {
      await write({ action: 'saveScores', data: { scores: Object.entries(scores).map(([visit_id, overall]) => ({ visit_id, overall })), order } });
      reload();
    } catch (e) {
      const msg = (e as Error).message;
      setRankNote(/unknown action|order/i.test(msg)
        ? 'Saved on this device only for now: your Sheet needs the Apps Script update to keep it.'
        : `Couldn't save to the Sheet (${msg}). It's kept on this device and will save next time.`);
    }
  }, [write, reload]);
  // Once the Sheet has a score or the order, drop the copy on this device.
  useEffect(() => {
    if (!data) return;
    if (Object.keys(pending).length) {
      const inSheet = new Map(data.data.visits.map((v) => [v.visit_id, v.overall]));
      const left = Object.fromEntries(Object.entries(pending).filter(([id, s]) => inSheet.has(id) && inSheet.get(id) !== s));
      if (Object.keys(left).length !== Object.keys(pending).length) { setPending(left); writePendingScores(left); }
    }
    if (localOrder) {
      const sheet = [...rankMap(views, null).entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
      if (sheet.join() === localOrder.join()) { setLocalOrder(null); writeLocalOrder(null); }
    }
  }, [data, views, pending, localOrder]);
  // Left on this device by an earlier visit that didn't reach the Sheet: try once more.
  useEffect(() => {
    const p = pendingAtStart.current;
    if (!p || !canEdit || !data) return;
    pendingAtStart.current = null;
    void saveScores(p.scores, p.order ?? sortViews(scoredViews, 'score', null, rank).map((v) => v.sandwich.sandwich_id));
  }, [canEdit, data, saveScores, scoredViews, rank]);
  // Scores from before half points (like 8.4), or an old hand ranking: snap them to half points once, keeping the
  // order he sees.
  const snapped = useRef(false);
  useEffect(() => {
    if (snapped.current || !canEdit || !data || pendingAtStart.current) return;
    snapped.current = true;
    const legacy = rankedOrder(scoredViews, rank);
    const snap = snapToHalves(legacy);
    const order = legacy.map((v) => v.sandwich.sandwich_id);
    const now = sortViews(scoredViews, 'score', null, rank).map((v) => v.sandwich.sandwich_id);
    if (!snap.size && order.join() === now.join()) return;
    void saveScores(toVisitScores(legacy, snap), order);
  }, [canEdit, data, scoredViews, rank, saveScores]);
  const sorted = useMemo(() => sortViews(filteredScored, sortBy, me, rank), [filteredScored, sortBy, me, rank]);
  const place = (id: string, order: string[], score: number | null, from: number, to: number) => {
    const v = scoredViews.find((x) => x.sandwich.sandwich_id === id)!;
    const scores = score != null && score !== v.score ? toVisitScores([v], new Map([[id, score]])) : {};
    setMoves((m) => { const n = new Map(m); if (from === to) n.delete(id); else n.set(id, { from, to }); return n; });
    void saveScores(scores, order);
  };
  const reorder = canEdit && sortBy === 'score' && groupBy === 'none' ? {
    onMove: (id: string, target: { beforeId?: string; afterId?: string }) => {
      const full = sortViews(scoredViews, 'score', null, rank);
      const byId = new Map(full.map((v) => [v.sandwich.sandwich_id, v]));
      const order = moveTo(full.map((v) => v.sandwich.sandwich_id), id, target);
      if (order.join() === full.map((v) => v.sandwich.sandwich_id).join()) return;
      // Positions as he sees them in this list, for the before/after marker.
      const shown = new Set(sorted.map((v) => v.sandwich.sandwich_id));
      const to = order.filter((x) => shown.has(x)).indexOf(id) + 1;
      const from = moves.get(id)?.from ?? sorted.findIndex((v) => v.sandwich.sandwich_id === id) + 1;
      const choice = dropChoice(order.map((x) => byId.get(x)!), id);
      if (!choice) { place(id, order, null, from, to); return; }
      const v = byId.get(id)!;
      setAsking({ id, name: `${v.shop?.name ?? 'Homemade'} ${v.sandwich.name}`, order, choice, from, to });
    },
    moves,
    note: rankNote,
  } : undefined;
  const scorePrompt = asking && (
    <ScoreChoice name={asking.name} choice={asking.choice} onCancel={() => setAsking(null)}
      onPick={(s) => { place(asking.id, asking.order, s, asking.from, asking.to); setAsking(null); }} />
  );
  const groups = useMemo(() => groupViews(sorted, groupBy), [sorted, groupBy]);
  const discover = useDiscover(discoverOn || (mode === 'area' && !!searchBox), me, miles, data?.data.shops ?? [], searchBox);
  const discoverPlaces = discover.places;
  const discoverBusy = discover.load !== 'done' && discover.load !== 'error';
  // Areas mode: one area at a time, with its visits, want-to-trys and new local spots.
  const [areaSort, setAreaSort] = useState<AreaSort>('az');
  const [pickedArea, setPickedArea] = useState<string | null>(null);
  const pickArea = (a: string) => { setFocusPlace(null); setPickedArea(a); setViewBox(null); setSearchBox(null); };
  const areas = useMemo(() => areaList(data?.data.shops ?? [], areaSort), [data, areaSort]);
  // A link from Stats names the area to open.
  const linkedArea = route.name === 'areas' ? route.area : undefined;
  useEffect(() => { if (linkedArea) pickArea(linkedArea); }, [linkedArea]);
  // Detour mode: a drive from A to B, and the shops a few minutes off it.
  const detour = useDetour(mode === 'detour', me, data?.data.shops ?? []);
  const detourStops = mode === 'detour' ? detour.stops : null;
  const detourRoute = useMemo(() => (detour.route ? { line: detour.route.line, from: detour.route.line[0], to: detour.route.line[detour.route.line.length - 1] } : null), [detour.route]);
  // A new trip starts with the whole route, not a stretch picked on the last one.
  useEffect(() => { setViewBox(null); }, [detour.route]);
  const selectedStop = mode === 'detour' && selectedShop ? stopById(detour, selectedShop) : undefined;
  const detourNew = useMemo<NewPlace[]>(() => (detourStops ?? []).flatMap((st) => (st.place ? [st.place] : [])), [detourStops]);
  const area = mode === 'area' ? (areas.find((a) => a.name === pickedArea) ?? areas[0])?.name ?? null : null;
  const areaLook = useArea(area ?? '', data?.data.shops ?? []);
  const areaWish = useMemo(() => (area && data ? data.data.shops.filter((s) => s.status === 'wishlist' && (s.geography === area
    || (areaLook.boundary && s.lat != null && s.lng != null && pointInArea({ lat: s.lat, lng: s.lng }, areaLook.boundary.geometry)))) : []),
  [area, data, areaLook.boundary]);
  const areaFound = useMemo<NewPlace[]>(() => (area && data && areaLook.boundary && areaLook.places.state === 'done'
    ? otherShopsInArea(areaLook.places.value, areaLook.boundary.geometry, data.data.shops).map((o) => ({ ...o, km: me ? distanceKm(me, o) : 0 }))
    : []), [area, data, areaLook.boundary, areaLook.places, me]);
  // Local spots get pins and the "New here" list; chains are listed apart, without pins.
  const areaInView = !!area && !!searchBox;
  const areaNew = useMemo(() => (areaInView ? discoverPlaces : areaFound.filter((o) => !o.chain)), [areaInView, discoverPlaces, areaFound]);
  const areaChains = useMemo(() => (areaInView ? [] : areaFound.filter((o) => o.chain)), [areaInView, areaFound]);

  const areaState = areaInView ? (discover.load === 'error' ? 'error' as const : discoverBusy ? 'loading' as const : 'done' as const)
    : !areaLook.boundary || areaLook.places.state === 'loading' ? 'loading' as const : areaLook.places.state;
  const nearbyWish = useMemo(() => (!discoverOn || !data ? [] : searchBox ? wishlistInBox(data.data.shops, searchBox, me)
    : me ? wishlistNear(data.data.shops, me, miles) : []), [discoverOn, me, miles, data, searchBox]);
  const pins = useMemo(() => {
    if (!data) return [];
    // "Want to try" shows only those shops; "Find something new" only the ones inside its circle (new places draw separately).
    if (mode === 'wish') return mapPins(data.data.shops, [], { showWishlist: true });
    if (mode === 'new') return mapPins(nearbyWish.map((w) => w.shop), [], { showWishlist: true });
    if (detourStops) return mapPins(detourStops.flatMap((st) => (st.shop ? [st.shop] : [])), views, { showWishlist: true });
    if (mode === 'area') {
      const ids = new Set(areaWish.map((s) => s.shop_id));
      return mapPins(data.data.shops.filter((s) => s.geography === area || ids.has(s.shop_id)), views, { showWishlist: true });
    }
    return mapPins(data.data.shops, filtered, { showWishlist: filters.showWishlist });
  }, [data, filtered, filters.showWishlist, mode, nearbyWish, area, areaWish, views, detourStops]);
  const options = useMemo(() => ({
    bread: uniq([...(data?.data.lists.bread ?? []), ...views.map((v) => v.sandwich.bread)]),
    meat: uniq([...(data?.data.lists.meat ?? []), ...views.map((v) => v.sandwich.meat)]),
    geography: uniq((data?.data.shops ?? []).map((s) => s.geography)),
  }), [data, views]);

  const changeMode = useCallback((m: MapMode) => {
    if ((m === 'new' || m === 'detour') && !me) locateOnMap();
    setFocusPlace(null);
    setViewBox(null);
    setSearchBox(null);
    setGoTo(null);
    setNamed(null);
    setMapMode(m);
  }, [me, locateOnMap]);
  const closeDiscover = useCallback(() => changeMode('all'), [changeMode]);
  const findByName = useCallback(async (q: string) => {
    const at = me ?? (viewBox ? boxCenter(viewBox) : searchBox ? boxCenter(searchBox) : { lat: 41.88, lng: -87.65 });
    const places = namedPlaces(await findShopsByName(q, at), at, data?.data.shops ?? []);
    setNamed({ q, places });
    setFocusPlace(places[0]?.id ?? null);
    if (places.length) {
      const near = places.slice(0, 5);
      const pad = 0.004;
      setGoTo({ name: q, box: {
        south: Math.min(...near.map((p) => p.lat)) - pad, north: Math.max(...near.map((p) => p.lat)) + pad,
        west: Math.min(...near.map((p) => p.lng)) - pad, east: Math.max(...near.map((p) => p.lng)) + pad,
      } });
    }
    return places.length;
  }, [me, viewBox, searchBox, data]);
  const goToPlace = useCallback(async (q: string) => {
    const found = await findPlace(q);
    if (!found) return false;
    setFocusPlace(null);
    setViewBox(null);
    setGoTo(found);
    setSearchBox(found.box);
    return true;
  }, []);
  // The Want to try tab is gone (the map has a Want to try mode); old links land there.
  useEffect(() => {
    if (route.name !== 'wishlist') return;
    changeMode('wish');
    location.replace('#/');
  }, [route.name, changeMode]);
  // Shops he looked up by name show on the map with the area's new spots.
  const newOnMap = useMemo(() => (named?.places.length
    ? [...named.places, ...discover.places.filter((p) => !named.places.some((n) => n.id === p.id))] : discover.places), [named, discover.places]);
  const discoverMap = useMemo(
    () => (discoverOn && searchBox ? { center: boxCenter(searchBox), km: 0, places: newOnMap, searching: discoverBusy }
      : discoverOn && me ? { center: snapCenter(me), km: miles * MI_TO_KM, places: newOnMap, searching: discoverBusy }
      : discoverOn && named?.places.length ? { center: named.places[0], km: 0, places: newOnMap, searching: false }
      : area ? { center: { lat: 0, lng: 0 }, km: 0, places: areaNew, searching: false }
      : detourStops ? { center: { lat: 0, lng: 0 }, km: 0, places: detourNew, searching: false } : null),
    [discoverOn, me, miles, newOnMap, named, discoverBusy, area, areaNew, searchBox, detourStops, detourNew],
  );
  // Signed-out visitors see the save buttons too; saving asks them to sign in.
  const canSave = true;
  const saveNewPlace = useCallback(async (o: NewPlace) => {
    if (!canEdit) throw new Error('Sign in with Google first: tap the profile icon at the top right.');
    await addShop(await wishlistShop(o, writer.geocode));
  }, [addShop, writer, canEdit]);

  const onSelect = useCallback((shopId: string) => {
    setSelectedShop(shopId);
  }, []);

  const clearShop = useCallback(() => setSelectedShop(null), []);
  const selected = useMemo(() => {
    const shop = selectedShop ? data?.data.shops.find((s) => s.shop_id === selectedShop) : undefined;
    return shop ? { shop, views: shopSandwiches(views, shop.shop_id) } : null;
  }, [selectedShop, data, views]);

  const afterSandwichEdit = useCallback((r: SaveVisitResult) => {
    reload();
    location.hash = href({ name: 'sandwich', id: r.sandwich_id });
  }, [reload]);

  useRestoreListScroll(!!data && route.name === 'home');

  const tab = route.name === 'wishlist' || route.name === 'review' || route.name === 'stats' ? route.name : route.name === 'drill' || areasPage ? 'stats' : route.name === 'home' || route.name === 'sandwich' || route.name === 'shop' ? 'home' : '';
  const needsOwner = route.name === 'add' || route.name === 'edit' || route.name === 'editSandwich' || route.name === 'review';

  return (
    <div class="app">
      <SavingNotice />
      <header class="topbar">
        <a class="brand" href={href({ name: "home" })}>🥪 <span class="brand-text"><span class="brand-name">Sandwich Station</span><span class="brand-byline">Where's your next stop?</span></span></a>
        <nav class="tabs" aria-label="Sections">
          <a href={href({ name: 'home' })} aria-current={tab === 'home' ? 'page' : undefined}>Sandwiches</a>
          <a href={href({ name: 'stats' })} aria-current={tab === 'stats' ? 'page' : undefined}>Stats</a>
          {canEdit && <a href={href({ name: 'review' })} aria-current={tab === 'review' ? 'page' : undefined}>Review</a>}
        </nav>
        {canEdit && <a class="button add-btn" href={href({ name: 'add' })} aria-label="Log a sandwich">+ Log</a>}
        <AccountMenu auth={auth} />
      </header>
      <DemoBanner auth={auth} />
      <Welcome auth={auth} />
      {error && (
        <div class="banner" role="status">
          {data ? 'Showing saved data. ' : ''}Couldn't refresh: {error} <button type="button" class="link" onClick={reload}>Retry</button>
        </div>
      )}
      {!data && !error && <p class="loading">Loading sandwiches…</p>}
      {data && route.name === 'sandwich' && (() => {
        const v = views.find((x) => x.sandwich.sandwich_id === route.id);
        return v ? <Detail key={`${route.id}:${route.visit ?? ''}`} v={v} focusVisit={route.visit} all={views} canEdit={canEdit} auth={auth} me={me} ranks={overallRank} onHadAgain={canEdit ? hadAgain : undefined} /> : <p class="empty">Sandwich not found. <a href="#/">Back</a></p>;
      })()}
      {data && route.name === 'shop' && (() => {
        const shop = data.data.shops.find((x) => x.shop_id === route.id);
        return shop
          ? <ShopPage key={shop.shop_id} shop={shop} views={shopSandwiches(views, shop.shop_id)} all={views} canEdit={canEdit} onSaveShop={addShop} geocode={writer.geocode} me={me} ranks={overallRank} />
          : <p class="empty">Shop not found. <a href="#/">Back</a></p>;
      })()}
      {data && canEdit && route.name === 'editSandwich' && (() => {
        const v = views.find((x) => x.sandwich.sandwich_id === route.id);
        return v
          ? <SandwichForm key={route.id} v={v} data={data.data} all={views} writer={writer} onSaved={afterSandwichEdit} />
          : <p class="empty">Sandwich not found. <a href="#/">Back</a></p>;
      })()}
      {data && needsOwner && !canEdit && (
        <div class="empty">{auth.status === 'checking' ? 'Checking sign-in…' : <><p>Sign in with Google to log your own sandwiches.</p>{auth.status === 'signed-out' && <GoogleButton auth={auth} />}</>}</div>
      )}
      {data && canEdit && route.name === 'add' && (
        <VisitForm key={`add-${route.shopId}-${route.sandwichId}-${route.copyFrom}`} data={data.data} writer={writer} onSaved={afterSave} shopId={route.shopId} sandwichId={route.sandwichId} copyFrom={route.copyFrom} />
      )}
      {data && canEdit && route.name === 'edit' && (
        <VisitForm key={`edit-${route.visitId}`} data={data.data} writer={writer} onSaved={afterSave} visitId={route.visitId} />
      )}
      {data && canEdit && route.name === 'review' && (
        <Review data={data.data} views={views} shops={data.data.shops} reload={reload} uploadPhoto={writer.uploadPhoto}
          setPhoto={async (sandwichId, visitId, photoId) => { await write({ action: 'saveVisit', data: { sandwich: { sandwich_id: sandwichId }, visit: { visit_id: visitId, photo_id: photoId } } }); }}
          confirmVisit={async (sandwichId, visitId) => { await write({ action: 'saveVisit', data: { sandwich: { sandwich_id: sandwichId }, shop_id: views.find((v) => v.sandwich.sandwich_id === sandwichId)?.shop?.shop_id, visit: { visit_id: visitId, score_status: 'confirmed' } } }); reload(); }}
          confirmShop={async (shopId) => { await write({ action: 'saveShop', data: { shop_id: shopId, location_confirmed: true } }); reload(); }} />
      )}
      {data && route.name === 'stats' && <Stats views={views} shops={data.data.shops} />}
      {data && route.name === 'drill' && (
        <DrillPage key={`${route.kind}/${route.value}/${route.period ?? ''}`} drill={{ kind: route.kind, value: route.value, period: route.period }} views={views} shops={data.data.shops} ranks={overallRank} />
      )}
      {data && (route.name === 'home' || areasPage) && (
        <main class="home">
          <div class="home-map">
            <MapView pins={pins} selectedShop={selectedShop} onSelect={onSelect} onClear={clearShop} me={me}
              onLocate={locateOnMap} locating={locating}
              discover={discoverMap} focusPlace={focusPlace} onPlace={setFocusPlace} fitKey={area ? `area:${area}` : mode} outline={area ? areaLook.boundary : null}
              onSaveNew={canSave ? saveNewPlace : undefined}
              onUserMove={discoverOn || area || (mode === 'detour' && detour.route) ? setViewBox : undefined} goTo={goTo?.box ?? null} route={mode === 'detour' ? detourRoute : null} views={views}
              closedIds={mode === 'detour' ? detour.stops.filter((st) => st.openState?.open === false).map((st) => st.id).join(',') : ''}
              placeInfo={mode === 'detour' ? (id) => {
                const st = stopById(detour, id);
                const flag = chainProps.onFlagChain;
                return st ? detourPopupInfo(detour, st, flag ? [
                  { label: 'Chain?', testid: 'popup-chain', run: async () => chainNote(st.name, await flag(st.name), 'chain') },
                  { label: 'No sandwiches here?', testid: 'popup-no-sandwiches', run: async () => chainNote(st.name, await flag(st.name), 'noSandwiches') },
                ] : undefined) : null;
              } : undefined} />
            {areasPage
              ? <a class="areas-back" href={href({ name: 'stats' })} data-testid="areas-back"><span aria-hidden="true">←</span> Stats · Areas</a>
              : <MapModes mode={mapMode} onChange={changeMode} />}
            {mode === 'detour' && <DetourForm d={detour} me={me} locating={locating} onLocate={locateOnMap} />}
            {mode === 'detour' && <DetourMapStatus d={detour} />}
            {mode === 'detour' && detour.route && ((viewBox && viewBox !== detour.area) || detour.area) && (
              <div class="detour-stretch-btns">
                {viewBox && viewBox !== detour.area && (
                  <button type="button" class="search-here" data-testid="detour-only-here" onClick={() => { clearShop(); setFocusPlace(null); detour.setArea(viewBox); }}>
                    Only this stretch
                  </button>
                )}
                {detour.area && (
                  <button type="button" class="search-here detour-full-route" data-testid="detour-full-route" onClick={() => {
                    detour.setArea(null);
                    // Show the whole drive again.
                    const line = detour.route!.line;
                    const lats = line.map((p) => p.lat), lngs = line.map((p) => p.lng);
                    setGoTo({ name: 'route', box: { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) } });
                    setViewBox(null);
                  }}>
                    Full route
                  </button>
                )}
              </div>
            )}
            {(discoverOn || area) && viewBox && viewBox !== searchBox && (
              <button type="button" class="search-here" data-testid="search-here" onClick={() => { setFocusPlace(null); setGoTo(null); setSearchBox(viewBox); }}>
                <span aria-hidden="true">⟳</span> Search this area
              </button>
            )}
            {discoverOn && (
              <DiscoverMapStatus me={me} locating={locating} onLocate={locateOnMap} miles={miles} load={discover.load} retry={discover.retry} inView={!!searchBox}
                newCount={discover.places.length} savedCount={nearbyWish.length}
                onPick={() => pickDiscover(discover.places, nearbyWish, focusPlace, setFocusPlace, onSelect)} />
            )}
            {mode === 'all' && !selected && (
              <ListPeek label={filtered.length ? `${filtered.length} sandwich${filtered.length === 1 ? '' : 'es'} in the list below` : 'Your list is below'} />
            )}
            {mode === 'wish' && !selected && <ListPeek label="Want-to-try list below" />}
            {area && <AreaMapStatus area={areaInView ? 'this map view' : area} state={areaState} newCount={areaNew.length} retry={areaInView ? discover.retry : areaLook.retry} />}
          </div>
          <div class="home-list">
            {/* Phones: the card sits at the top of the list, so the list scrolls up under it. Wide screens: it floats over the map. */}
            {selected && <ShopCard shop={selected.shop} views={selected.views} all={views} onClose={clearShop} class="shop-card-home" ranks={overallRank}
              extra={selectedStop ? <DetourCardInfo d={detour} stop={selectedStop} /> : undefined} />}
            {discoverOn && (
              <DiscoverPanel me={me} locating={locating} onLocate={locateOnMap} miles={miles} inView={!!searchBox}
                inViewLabel={goTo && searchBox === goTo.box ? goTo.name : 'this map view'} onGoTo={goToPlace}
                onFindShop={findByName} named={named} onClearNamed={() => setNamed(null)}
                myShops={data.data.shops}
                setMiles={(m) => { setMiles(m); setSearchBox(null); setViewBox(null); setGoTo(null); }}
                load={discover.load} error={discover.error} retry={discover.retry} places={discover.places} saved={nearbyWish} onShop={onSelect} views={views}
                focusId={focusPlace} setFocus={setFocusPlace} canEdit={canSave} onSave={saveNewPlace} onClose={closeDiscover} {...chainProps} />
            )}
            {mode === 'wish' && (
              <>
                {canEdit && <div class="wish-add"><AddShop onAdd={addShop} geocode={writer.geocode} /></div>}
                <WishShopList shops={data.data.shops} views={views} me={me} selectedShop={selectedShop} onSelect={onSelect} />
              </>
            )}
            {/* The sandwich list steps aside while a toggle's own list is showing. */}
            {mode === 'detour' && (
              <DetourList d={detour} views={views} selectedShop={selectedShop} focusPlace={focusPlace} onShop={(id) => { setFocusPlace(null); onSelect(id); }}
                onPlace={(id) => { clearShop(); setFocusPlace(id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            )}
            {mode === 'area' && (
              <>
                <AreaPills areas={areas} active={area} onPick={pickArea} sort={areaSort} setSort={setAreaSort} />
                {area && (
                  <AreaContents area={area} views={views} wish={areaWish} others={areaNew} chains={areaChains} onSave={canSave ? saveNewPlace : undefined}
                    othersState={areaState} retry={areaInView ? discover.retry : areaLook.retry} inView={areaInView}
                    onBackToArea={() => { setSearchBox(null); setViewBox(null); }}
                    me={me} selectedShop={selectedShop} onShop={onSelect} onPlace={setFocusPlace} onFlagChain={chainProps.onFlagChain} />
                )}
              </>
            )}
            {mode === 'all' && member && !views.length && (
              <div class="empty-log" data-testid="empty-log">
                <h2>Your Sandwich Station is empty</h2>
                <p class="small">Log the first sandwich you eat, then rate it and drag your list into order as it grows. Tap <strong>New</strong> on the map to find shops near you.</p>
                <a class="button" href={href({ name: 'add' })}>+ Log your first sandwich</a>
              </div>
            )}
            {mode === 'all' && (
              <>
                <FilterBar filters={filters} setFilters={setFilters} options={options} groupBy={groupBy} setGroupBy={setGroupBy}
                  sortBy={sortBy} setSortBy={setSortBy} onNearMe={nearMe} locating={locating} hasLocation={!!me} resultCount={filtered.length} />
                <CardList groups={groups} me={me} selectedShop={selectedShop} reorder={reorder} context={sortBy === 'score' ? 'Your ranking' : 'Your sandwiches'} />
                {scorePrompt}
              </>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
