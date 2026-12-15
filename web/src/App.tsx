import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { loadDataset, type Cached } from './data/api';
import {
  applyFilters, buildViews, emptyFilters, groupViews, mapPins, sortViews, type Filters, type GroupBy, type SortBy,
} from './domain/logic';
import type { LatLng } from './domain/types';
import { CardList } from './ui/CardList';
import { Detail } from './ui/Detail';
import { FilterBar } from './ui/Filters';
import { MapView } from './ui/MapView';
import { href, useRoute } from './ui/route';
import { Wishlist } from './ui/Wishlist';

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
  const canEdit = false; // M6: Google sign-in

  const reload = useCallback(() => {
    loadDataset((c) => { setData(c); setError(null); }, (e) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

  const nearMe = useCallback(() => {
    if (!navigator.geolocation) { setError('Location is not available in this browser.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setSortBy('distance'); setLocating(false); },
      () => { setError('Could not get your location.'); setLocating(false); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, []);

  const views = useMemo(() => (data ? buildViews(data.data) : []), [data]);
  const filtered = useMemo(() => applyFilters(views, filters), [views, filters]);
  const sorted = useMemo(() => sortViews(filtered, sortBy, me), [filtered, sortBy, me]);
  const groups = useMemo(() => groupViews(sorted, groupBy), [sorted, groupBy]);
  const pins = useMemo(() => (data ? mapPins(data.data.shops, filtered, { showWishlist: filters.showWishlist }) : []), [data, filtered, filters.showWishlist]);
  const options = useMemo(() => ({
    bread: uniq([...(data?.data.lists.bread ?? []), ...views.map((v) => v.sandwich.bread)]),
    meat: uniq([...(data?.data.lists.meat ?? []), ...views.map((v) => v.sandwich.meat)]),
    geography: uniq((data?.data.shops ?? []).map((s) => s.geography)),
  }), [data, views]);

  const onSelect = useCallback((shopId: string) => {
    setSelectedShop(shopId);
    requestAnimationFrame(() => document.querySelector(`[data-shop="${CSS.escape(shopId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, []);

  const tab = route.name === 'wishlist' ? 'wishlist' : 'home';

  return (
    <div class="app">
      <header class="topbar">
        <a class="brand" href={href({ name: 'home' })}>🥪 Sandwich Log</a>
        <nav class="tabs" aria-label="Sections">
          <a href={href({ name: 'home' })} aria-current={tab === 'home' ? 'page' : undefined}>Sandwiches</a>
          <a href={href({ name: 'wishlist' })} aria-current={tab === 'wishlist' ? 'page' : undefined}>Want to try</a>
        </nav>
      </header>
      {error && (
        <div class="banner" role="status">
          {data ? 'Showing saved data. ' : ''}Couldn't refresh: {error} <button type="button" class="link" onClick={reload}>Retry</button>
        </div>
      )}
      {!data && !error && <p class="loading">Loading sandwiches…</p>}
      {data && route.name === 'sandwich' && (() => {
        const v = views.find((x) => x.sandwich.sandwich_id === route.id);
        return v ? <Detail v={v} all={views} canEdit={canEdit} /> : <p class="empty">Sandwich not found. <a href="#/">Back</a></p>;
      })()}
      {data && route.name === 'wishlist' && (
        <Wishlist shops={data.data.shops} me={me} onNearMe={nearMe} locating={locating} canEdit={canEdit} />
      )}
      {data && route.name !== 'sandwich' && route.name !== 'wishlist' && (
        <main class="home">
          <div class="home-map"><MapView pins={pins} selectedShop={selectedShop} onSelect={onSelect} me={me} /></div>
          <div class="home-list">
            <FilterBar filters={filters} setFilters={setFilters} options={options} groupBy={groupBy} setGroupBy={setGroupBy}
              sortBy={sortBy} setSortBy={setSortBy} onNearMe={nearMe} locating={locating} hasLocation={!!me} resultCount={filtered.length} />
            <CardList groups={groups} me={me} selectedShop={selectedShop} />
          </div>
        </main>
      )}
    </div>
  );
}
