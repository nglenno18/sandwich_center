import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { fetchAreaBoundary, fetchSandwichPlaces } from '../data/osm';
import { useChainNames } from '../data/chains';
import { markChains, otherShopsInArea, pointInArea, type AreaBoundary, type Bbox, type OtherShop } from '../domain/area';
import { useDiscover } from './Discover';
import { defaultDrillSort, drillTitle, drillViews, type Drill, type DrillSort } from '../domain/drill';
import { groupViews, mapPins, sortViews } from '../domain/logic';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { AreaMap, OTHER_COLOR } from './AreaMap';
import { CardList } from './CardList';
import { MapView } from './MapView';
import { href } from './route';
import { WishToggle } from './WishToggle';
import { ShopCard, shopSandwiches } from './ShopCard';

const SORT_KEY = 'drill-sort';
const savedSort = (): DrillSort | null => {
  try { const v = localStorage.getItem(SORT_KEY); return v === 'score' || v === 'date' ? v : null; } catch { return null; }
};

type Load<T> = { state: 'loading' } | { state: 'done'; value: T } | { state: 'error'; message: string };

/** An area's outline and the other sandwich places in it. Pass an empty area to skip the lookups. */
export function useArea(area: string, shops: Shop[]) {
  const [boundary, setBoundary] = useState<AreaBoundary | null>(null);
  const [places, setPlaces] = useState<Load<OtherShop[]>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const inArea = useMemo(() => shops.filter((s) => (s.geography || 'Unknown') === area), [shops, area]);
  const points = useMemo<LatLng[]>(() => inArea.filter((s) => s.lat != null && s.lng != null).map((s) => ({ lat: s.lat!, lng: s.lng! })), [inArea]);
  const areaType = inArea.find((s) => s.area_type)?.area_type ?? 'chicago';

  useEffect(() => {
    let live = true;
    setBoundary(null);
    setPlaces({ state: 'loading' });
    if (!area) return;
    (async () => {
      try {
        const b = await fetchAreaBoundary(area, areaType, points);
        if (!live) return;
        setBoundary(b);
        const found = await fetchSandwichPlaces(b);
        if (live) setPlaces({ state: 'done', value: found });
      } catch (e) {
        if (live) setPlaces({ state: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { live = false; };
  }, [area, areaType, points, attempt]);

  const chains = useChainNames();
  const marked = useMemo<Load<OtherShop[]>>(() => (places.state === 'done' ? { state: 'done', value: markChains(places.value, chains) } : places), [places, chains]);
  return { boundary, places: marked, retry: () => setAttempt((n) => n + 1) };
}

function AreaSection({ area, shops, views, all, onSelect, showWish, setShowWish }: {
  area: string; shops: Shop[]; views: SandwichView[]; all: SandwichView[]; onSelect: (id: string) => void; showWish: boolean; setShowWish: (on: boolean) => void;
}) {
  const { boundary, places, retry } = useArea(area, shops);
  // His shops tagged with this area, plus wishlist shops that fall inside the outline.
  const pins = useMemo(() => {
    const here = shops.filter((s) => (s.geography || 'Unknown') === area
      || (s.status === 'wishlist' && boundary && s.lat != null && s.lng != null && pointInArea({ lat: s.lat, lng: s.lng }, boundary.geometry)));
    return mapPins(here, views, { showWishlist: showWish });
  }, [shops, area, views, boundary, showWish]);
  const areaOthers = useMemo(
    () => (boundary && places.state === 'done' ? otherShopsInArea(places.value.filter((o) => !o.chain), boundary.geometry, shops) : []),
    [boundary, places, shops],
  );
  // "Search this area": after he pans or zooms, look in the map view instead of the area's outline.
  const [viewBox, setViewBox] = useState<Bbox | null>(null);
  const [searchBox, setSearchBox] = useState<Bbox | null>(null);
  useEffect(() => { setViewBox(null); setSearchBox(null); }, [area]);
  const inView = useDiscover(!!searchBox, null, 1, shops, searchBox);
  const others: OtherShop[] = searchBox ? inView.places : areaOthers;
  // A fresh object each tap, so tapping the same shop again re-centers on it.
  const [focusOther, setFocusOther] = useState<{ id: string } | null>(null);
  const showOther = (id: string) => {
    setFocusOther({ id });
    document.querySelector('.drill-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const othersLoad = searchBox ? inView.load : places.state;
  // Said on the map itself, like the home map: a spinner while the outline or the shops are still coming in.
  const busy = !boundary ? `Finding ${area}…`
    : searchBox ? (othersLoad === 'loading' ? 'Searching this area…' : '')
    : places.state === 'loading' ? 'Finding sandwich shops…' : '';
  const eaten = pins.filter((p) => !p.wishlist).length;
  const wanted = pins.length - eaten;

  return (
    <>
      <div class="drill-map">
        <AreaMap boundary={boundary} pins={pins} others={others} views={all} onSelect={onSelect} onUserMove={setViewBox} focusOther={focusOther} loading={!!busy} />
        {busy && (
          <div class="map-busy" data-testid="drill-busy" aria-hidden="true">
            <span class="spinner spinner-lg" />
            <span>{busy}</span>
          </div>
        )}
        <WishToggle on={showWish} onChange={setShowWish} />
        {viewBox && viewBox !== searchBox && (
          <button type="button" class="search-here search-here-drill" data-testid="search-here" onClick={() => setSearchBox(viewBox)}>
            <span aria-hidden="true">⟳</span> Search this area
          </button>
        )}
      </div>
      <ul class="legend" aria-label="Map key">
        <li><span class="key key-mine" />Eaten here · {eaten}</li>
        {wanted > 0 && <li><span class="key key-wish" />Want to try · {wanted}</li>}
        <li><span class="key key-new" style={{ background: OTHER_COLOR }}>✦</span>Not on your lists{searchBox ? ' in this map view' : ''}{othersLoad === 'done' ? ` · ${others.length}` : ''}</li>
      </ul>
      <p class="muted small" data-testid="area-status">
        {!boundary && 'Finding the area outline…'}
        {boundary?.approximate && 'No outline for this area on OpenStreetMap, so the dashed circle covers your shops there. '}
        {searchBox ? <>
          {othersLoad !== 'done' && othersLoad !== 'error' && <><span class="spinner" aria-hidden="true" /> Looking for sandwich shops in this map view… </>}
          {othersLoad === 'error' && <>Couldn't search here: {inView.error} <button type="button" class="link" onClick={inView.retry}>Retry</button> </>}
          <button type="button" class="link" data-testid="back-to-area" onClick={() => { setSearchBox(null); setViewBox(null); }}>Back to just {area}</button>
        </> : <>
          {boundary && places.state === 'loading' && 'Looking for other sandwich shops…'}
          {places.state === 'error' && <>Couldn't load other shops: {places.message} <button type="button" class="link" onClick={retry}>Retry</button></>}
        </>}
      </p>
      {othersLoad === 'done' && (
        <details class="others" data-testid="other-shops" open={!!searchBox}>
          <summary>{others.length ? `${others.length} other local sandwich shop${others.length === 1 ? '' : 's'} ${searchBox ? 'in this map view' : 'here'}` : `No other local sandwich shops found ${searchBox ? 'in this map view' : 'here'}`}</summary>
          <ul>
            {others.map((o) => (
              <li key={o.id}>
                <button type="button" class="link other-name" data-testid="other-shop" onClick={() => showOther(o.id)}>{o.name}</button>
                <span class="muted"> · {o.kind}{o.address ? ` · ${o.address}` : ''}</span>
              </li>
            ))}
          </ul>
          <p class="muted small">Local spots only: chains are left out. From OpenStreetMap, where places are tagged as delis or sandwich shops or have sandwich words in their name, so some may be missing or closed.</p>
        </details>
      )}
    </>
  );
}

export function DrillPage({ drill, views, shops, ranks }: { drill: Drill; views: SandwichView[]; shops: Shop[]; ranks?: Map<string, number> }) {
  const [selected, setSelected] = useState<string | null>(null);
  const matching = useMemo(() => drillViews(views, drill), [views, drill]);
  // The order he picks sticks across Stats lists, so "most recent" stays on as he taps around.
  const [sortBy, setSortByState] = useState<DrillSort>(() => savedSort() ?? defaultDrillSort(drill.kind));
  const setSortBy = (s: DrillSort) => {
    setSortByState(s);
    try { localStorage.setItem(SORT_KEY, s); } catch { /* private mode: just this page */ }
  };
  const groups = useMemo(() => groupViews(sortViews(matching, sortBy), drill.kind === 'shops' ? 'shop' : 'none'), [matching, drill, sortBy]);
  const [showWish, setShowWish] = useState(drill.kind === 'area');
  const pins = useMemo(() => mapPins(shops, matching, { showWishlist: showWish }), [shops, matching, showWish]);
  const scored = matching.filter((v) => v.score != null);
  const avg = scored.length ? scored.reduce((n, v) => n + v.score!, 0) / scored.length : null;
  const shopCount = new Set(matching.filter((v) => v.shop).map((v) => v.shop!.shop_id)).size;
  const visitCount = matching.reduce((n, v) => n + v.visits.length, 0);

  const onSelect = useCallback((shopId: string) => setSelected(shopId), []);
  const clear = useCallback(() => setSelected(null), []);
  const selectedShop = selected ? shops.find((s) => s.shop_id === selected) : undefined;

  return (
    <section class="page drill" data-testid="drill">
      <a class="back" href={href({ name: 'stats' })}>← Stats</a>
      <h1>{drillTitle(drill)}</h1>
      <p class="muted">
        {matching.length} sandwich{matching.length === 1 ? '' : 'es'}
        {shopCount > 0 && ` · ${shopCount} shop${shopCount === 1 ? '' : 's'}`}
        {(drill.kind === 'visits' || drill.kind === 'month') && ` · ${visitCount} visit${visitCount === 1 ? '' : 's'}`}
        {avg != null && ` · avg ${avg.toFixed(1)}`}
      </p>
      {drill.kind === 'area'
        ? <AreaSection area={drill.value} shops={shops} views={matching} all={views} onSelect={onSelect} showWish={showWish} setShowWish={setShowWish} />
        : pins.length > 0 && <div class="drill-map"><MapView pins={pins} selectedShop={selected} onSelect={onSelect} onClear={clear} me={null} views={views} /><WishToggle on={showWish} onChange={setShowWish} /></div>}
      <div class="list-controls">
        <label class="pill-select pill-select-on"><span>Sort</span>
          <select value={sortBy} onChange={(e) => setSortBy((e.target as HTMLSelectElement).value as DrillSort)} aria-label="Sort by" data-testid="drill-sort">
            <option value="score">Score</option>
            <option value="date">Most recent visit</option>
          </select>
        </label>
      </div>
      <CardList groups={groups} me={null} selectedShop={selected} context={drillTitle(drill)} />
      {selectedShop && <ShopCard shop={selectedShop} views={shopSandwiches(views, selectedShop.shop_id)} all={views} onClose={clear} ranks={ranks} />}
    </section>
  );
}
