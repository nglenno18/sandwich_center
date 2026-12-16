import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { API_URL, loadDataset, type Cached } from './data/api';
import { useAuth } from './data/auth';
import { resizePhoto } from './data/photo';
import { postWrite, WriteError } from './data/write';
import type { GeocodeResult, SaveVisitResult, ShopInput, WriteRequest } from './domain/api-types';
import {
  applyFilters, buildViews, emptyFilters, groupViews, mapPins, sortViews, type Filters, type GroupBy, type SortBy,
} from './domain/logic';
import type { LatLng } from './domain/types';
import { CardList } from './ui/CardList';
import { Detail } from './ui/Detail';
import { DrillPage } from './ui/Drill';
import { FilterBar } from './ui/Filters';
import { MapView } from './ui/MapView';
import { href, useRoute } from './ui/route';
import { AccountMenu } from './ui/AccountMenu';
import { Review } from './ui/Review';
import { SandwichForm } from './ui/SandwichForm';
import { GoogleButton } from './ui/SignIn';
import { ShopPage } from './ui/ShopPage';
import { ShopCard, shopSandwiches } from './ui/ShopCard';
import { MapModes, type MapMode } from './ui/MapModes';
import { Stats } from './ui/Stats';
import { VisitForm, type Writer } from './ui/VisitForm';
import { Wishlist } from './ui/Wishlist';
import { WishShopList } from './ui/ShopList';
import { DiscoverMapStatus, DiscoverPanel, pickDiscover, useDiscover, wishlistShop } from './ui/Discover';
import { MI_TO_KM, snapCenter, wishlistNear, type NewPlace, type RadiusMi } from './domain/nearby';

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
  const [mapMode, setMapMode] = useState<MapMode>('all');
  const discoverOn = mapMode === 'new';
  const [miles, setMiles] = useState<RadiusMi>(1);
  const [focusPlace, setFocusPlace] = useState<string | null>(null);
  const auth = useAuth();
  const canEdit = auth.status === 'owner';

  const reload = useCallback(() => {
    loadDataset((c) => { setData(c); setError(null); }, (e) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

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
  const locateOnMap = useCallback(() => locate(false), [locate]);

  const write = useCallback(async <T,>(req: WriteRequest): Promise<T> => {
    if (!auth.session) throw new WriteError('Sign in first', 'auth');
    try {
      return await postWrite<T>(req, auth.session.token, API_URL);
    } catch (e) {
      if (e instanceof WriteError && e.code === 'auth') auth.expire();
      throw e;
    }
  }, [auth]);

  const writer: Writer = useMemo(() => ({
    saveVisit: (data) => write<SaveVisitResult>({ action: 'saveVisit', data }),
    uploadPhoto: async (file) => (await write<{ photo_id: string }>({ action: 'uploadPhoto', data: await resizePhoto(file) })).photo_id,
    geocode: (query) => write<GeocodeResult>({ action: 'geocode', data: { query } }),
  }), [write]);

  const afterSave = useCallback((r: SaveVisitResult) => {
    reload();
    location.hash = href({ name: 'sandwich', id: r.sandwich_id });
  }, [reload]);

  const addShop = useCallback(async (s: ShopInput) => {
    await write({ action: 'saveShop', data: s });
    reload();
  }, [write, reload]);

  const views = useMemo(() => (data ? buildViews(data.data) : []), [data]);
  const filtered = useMemo(() => applyFilters(views, filters), [views, filters]);
  const sorted = useMemo(() => sortViews(filtered, sortBy, me), [filtered, sortBy, me]);
  const groups = useMemo(() => groupViews(sorted, groupBy), [sorted, groupBy]);
  const nearbyWish = useMemo(() => (discoverOn && me && data ? wishlistNear(data.data.shops, me, miles) : []), [discoverOn, me, miles, data]);
  const pins = useMemo(() => {
    if (!data) return [];
    // "Want to try" shows only those shops; "Find something new" only the ones inside its circle (new places draw separately).
    if (mapMode === 'wish') return mapPins(data.data.shops, [], { showWishlist: true });
    if (mapMode === 'new') return mapPins(nearbyWish.map((w) => w.shop), [], { showWishlist: true });
    return mapPins(data.data.shops, filtered, { showWishlist: filters.showWishlist });
  }, [data, filtered, filters.showWishlist, mapMode, nearbyWish]);
  const options = useMemo(() => ({
    bread: uniq([...(data?.data.lists.bread ?? []), ...views.map((v) => v.sandwich.bread)]),
    meat: uniq([...(data?.data.lists.meat ?? []), ...views.map((v) => v.sandwich.meat)]),
    geography: uniq((data?.data.shops ?? []).map((s) => s.geography)),
  }), [data, views]);

  const discover = useDiscover(discoverOn, me, miles, data?.data.shops ?? []);
  const changeMode = useCallback((m: MapMode) => {
    if (m === 'new' && !me) locateOnMap();
    setFocusPlace(null);
    setMapMode(m);
  }, [me, locateOnMap]);
  const closeDiscover = useCallback(() => changeMode('all'), [changeMode]);
  const discoverMap = useMemo(
    () => (discoverOn && me ? { center: snapCenter(me), km: miles * MI_TO_KM, places: discover.places, searching: discover.load !== 'done' && discover.load !== 'error' } : null),
    [discoverOn, me, miles, discover.places, discover.load],
  );
  const saveNewPlace = useCallback(async (o: NewPlace) => addShop(await wishlistShop(o, writer.geocode)), [addShop, writer]);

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

  const tab = route.name === 'wishlist' || route.name === 'review' || route.name === 'stats' ? route.name : route.name === 'drill' ? 'stats' : route.name === 'home' || route.name === 'sandwich' || route.name === 'shop' ? 'home' : '';
  const needsOwner = route.name === 'add' || route.name === 'edit' || route.name === 'editSandwich' || route.name === 'review';

  return (
    <div class="app">
      <header class="topbar">
        <a class="brand" href={href({ name: "home" })}>🥪 <span class="brand-text">Sandwich Log</span></a>
        <nav class="tabs" aria-label="Sections">
          <a href={href({ name: 'home' })} aria-current={tab === 'home' ? 'page' : undefined}>Sandwiches</a>
          <a href={href({ name: 'wishlist' })} aria-current={tab === 'wishlist' ? 'page' : undefined}>Want to try</a>
          <a href={href({ name: 'stats' })} aria-current={tab === 'stats' ? 'page' : undefined}>Stats</a>
          {canEdit && <a href={href({ name: 'review' })} aria-current={tab === 'review' ? 'page' : undefined}>Review</a>}
        </nav>
        {canEdit && <a class="button add-btn" href={href({ name: 'add' })} aria-label="Log a sandwich">+ Log</a>}
        <AccountMenu auth={auth} />
      </header>
      {error && (
        <div class="banner" role="status">
          {data ? 'Showing saved data. ' : ''}Couldn't refresh: {error} <button type="button" class="link" onClick={reload}>Retry</button>
        </div>
      )}
      {!data && !error && <p class="loading">Loading sandwiches…</p>}
      {data && route.name === 'sandwich' && (() => {
        const v = views.find((x) => x.sandwich.sandwich_id === route.id);
        return v ? <Detail v={v} all={views} canEdit={canEdit} auth={auth} /> : <p class="empty">Sandwich not found. <a href="#/">Back</a></p>;
      })()}
      {data && route.name === 'shop' && (() => {
        const shop = data.data.shops.find((x) => x.shop_id === route.id);
        return shop
          ? <ShopPage key={shop.shop_id} shop={shop} views={shopSandwiches(views, shop.shop_id)} all={views} canEdit={canEdit} onSaveShop={addShop} geocode={writer.geocode} />
          : <p class="empty">Shop not found. <a href="#/">Back</a></p>;
      })()}
      {data && canEdit && route.name === 'editSandwich' && (() => {
        const v = views.find((x) => x.sandwich.sandwich_id === route.id);
        return v
          ? <SandwichForm key={route.id} v={v} data={data.data} all={views} writer={writer} onSaved={afterSandwichEdit} />
          : <p class="empty">Sandwich not found. <a href="#/">Back</a></p>;
      })()}
      {data && route.name === 'wishlist' && (
        <Wishlist shops={data.data.shops} views={views} me={me} onNearMe={nearMe} locating={locating} canEdit={canEdit} onAddShop={addShop} geocode={writer.geocode} />
      )}
      {data && needsOwner && !canEdit && (
        <div class="empty">{auth.status === 'checking' ? 'Checking sign-in…' : <><p>Sign in as the owner to add or edit sandwiches.</p>{auth.status === 'signed-out' && <GoogleButton auth={auth} />}</>}</div>
      )}
      {data && canEdit && route.name === 'add' && (
        <VisitForm key={`add-${route.shopId}-${route.sandwichId}`} data={data.data} writer={writer} onSaved={afterSave} shopId={route.shopId} sandwichId={route.sandwichId} />
      )}
      {data && canEdit && route.name === 'edit' && (
        <VisitForm key={`edit-${route.visitId}`} data={data.data} writer={writer} onSaved={afterSave} visitId={route.visitId} />
      )}
      {data && canEdit && route.name === 'review' && (
        <Review views={views} shops={data.data.shops}
          confirmVisit={async (sandwichId, visitId) => { await write({ action: 'saveVisit', data: { sandwich: { sandwich_id: sandwichId }, shop_id: views.find((v) => v.sandwich.sandwich_id === sandwichId)?.shop?.shop_id, visit: { visit_id: visitId, score_status: 'confirmed' } } }); reload(); }}
          confirmShop={async (shopId) => { await write({ action: 'saveShop', data: { shop_id: shopId, location_confirmed: true } }); reload(); }} />
      )}
      {data && route.name === 'stats' && <Stats views={views} />}
      {data && route.name === 'drill' && (
        <DrillPage key={`${route.kind}/${route.value}`} drill={{ kind: route.kind, value: route.value }} views={views} shops={data.data.shops} />
      )}
      {data && route.name === 'home' && (
        <main class="home">
          <div class="home-map">
            <MapView pins={pins} selectedShop={selectedShop} onSelect={onSelect} onClear={clearShop} me={me}
              onLocate={locateOnMap} locating={locating}
              discover={discoverMap} focusPlace={focusPlace} onPlace={setFocusPlace} fitKey={mapMode} />
            <MapModes mode={mapMode} onChange={changeMode} />
            {discoverOn && (
              <DiscoverMapStatus me={me} locating={locating} onLocate={locateOnMap} miles={miles} load={discover.load} retry={discover.retry}
                newCount={discover.places.length} savedCount={nearbyWish.length}
                onPick={() => pickDiscover(discover.places, nearbyWish, focusPlace, setFocusPlace, onSelect)} />
            )}
          </div>
          <div class="home-list">
            {discoverOn && (
              <DiscoverPanel me={me} locating={locating} onLocate={locateOnMap} miles={miles} setMiles={setMiles}
                load={discover.load} error={discover.error} retry={discover.retry} places={discover.places} saved={nearbyWish} onShop={onSelect} views={views}
                focusId={focusPlace} setFocus={setFocusPlace} canEdit={canEdit} onSave={saveNewPlace} onClose={closeDiscover} />
            )}
            {mapMode === 'wish' && (
              <WishShopList shops={data.data.shops} views={views} me={me} selectedShop={selectedShop} onSelect={onSelect} />
            )}
            {/* The sandwich list steps aside while a toggle's own list is showing. */}
            {mapMode === 'all' && (
              <>
                <FilterBar filters={filters} setFilters={setFilters} options={options} groupBy={groupBy} setGroupBy={setGroupBy}
                  sortBy={sortBy} setSortBy={setSortBy} onNearMe={nearMe} locating={locating} hasLocation={!!me} resultCount={filtered.length} />
                <CardList groups={groups} me={me} selectedShop={selectedShop} />
              </>
            )}
          </div>
          {selected && <ShopCard shop={selected.shop} views={selected.views} all={views} onClose={clearShop} class="shop-card-home" coverFrom=".home-list" />}
        </main>
      )}
    </div>
  );
}
