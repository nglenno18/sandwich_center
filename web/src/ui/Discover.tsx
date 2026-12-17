import { useEffect, useMemo, useState } from 'preact/hooks';
import { fetchSandwichPlaces } from '../data/osm';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import type { OtherShop } from '../domain/area';
import { newPlacesNear, pickOne, RADII_MI, searchArea, type NewPlace, type RadiusMi } from '../domain/nearby';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { directionsUrl, formatKm } from './format';
import { href } from './route';
import { GuessBadge } from './ShopList';
import { predictShopScore } from '../domain/predict';

export function discoverPool(places: NewPlace[], saved: { shop: Shop }[]): { id: string }[] {
  return [...places.map((p) => ({ id: p.id })), ...saved.map((w) => ({ id: `shop:${w.shop.shop_id}` }))];
}

/** Random pick across new places and want-to-trys; a want-to-try opens its shop card. */
export function pickDiscover(places: NewPlace[], saved: { shop: Shop }[], focusId: string | null,
  setFocus: (id: string | null) => void, onShop: (shopId: string) => void) {
  const id = pickOne(discoverPool(places, saved), focusId)?.id ?? null;
  setFocus(id);
  if (id?.startsWith('shop:')) onShop(id.slice(5));
}

export const MIN_SPIN_MS = 900;

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'done'; found: OtherShop[] } | { state: 'error'; message: string };

/** Looks up sandwich places around him while "Find something new" is on. Re-filters without a new lookup when his lists change. */
export function useDiscover(on: boolean, me: LatLng | null, miles: RadiusMi, shops: Shop[]) {
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const area = useMemo(() => (on && me ? searchArea(me, miles) : null), [on, me, miles]);
  useEffect(() => {
    if (!area) { setLoad({ state: 'idle' }); return; }
    let live = true;
    setLoad({ state: 'loading' });
    // Even a cached answer keeps the spinner up for a moment, so a tap visibly does something.
    const minWait = new Promise((r) => setTimeout(r, MIN_SPIN_MS));
    Promise.all([fetchSandwichPlaces(area), minWait])
      .then(([found]) => live && setLoad({ state: 'done', found }))
      .catch((e: Error) => live && setLoad({ state: 'error', message: e.message }));
    return () => { live = false; };
  }, [area, attempt]);
  const places = useMemo(
    () => (load.state === 'done' && me ? newPlacesNear(load.found, me, miles, shops) : []),
    [load, me, miles, shops],
  );
  return { load: load.state, error: load.state === 'error' ? load.message : '', places, retry: () => setAttempt((n) => n + 1) };
}

/** A new place as a shop row, so Claude's rating can score it like his own shops (local, at its spot). */
export function placeAsShop(o: NewPlace): Shop {
  return {
    shop_id: o.id, name: o.name, status: 'wishlist', address: o.address, lat: o.lat, lng: o.lng, geography: '', area_type: '',
    chain: 'local', chain_override: false, location_confirmed: false, wishlist_note: '',
  };
}

export function googleMapsUrl(o: OtherShop): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.name} ${o.address}`.trim())}%20${o.lat},${o.lng}`;
}

/** The new shop row for his want-to-try list, filled in from the map data and, when it answers, Google's address lookup. */
export async function wishlistShop(o: NewPlace, geocode?: (q: string) => Promise<GeocodeResult>): Promise<ShopInput> {
  const shop: ShopInput = {
    name: o.name, status: 'wishlist', chain: 'local', address: o.address, lat: o.lat, lng: o.lng,
    wishlist_note: `Found nearby (${o.kind.toLowerCase()})`,
  };
  try {
    const g = geocode ? await geocode(`${o.lat},${o.lng}`) : null;
    if (g) {
      shop.geography = g.locality && g.locality !== 'Chicago' ? g.locality : g.neighborhood || g.locality;
      shop.area_type = g.locality === 'Chicago' ? 'chicago' : 'suburb';
      if (!shop.address) shop.address = g.formatted_address;
    }
  } catch {
    // Save it without an area; the Review tab can fix that later.
  }
  return shop;
}

interface Props {
  me: LatLng | null;
  locating: boolean;
  onLocate: () => void;
  miles: RadiusMi;
  setMiles: (m: RadiusMi) => void;
  load: 'idle' | 'loading' | 'done' | 'error';
  error: string;
  retry: () => void;
  places: NewPlace[];
  /** His want-to-try shops inside the circle. */
  saved: { shop: Shop; km: number }[];
  onShop: (shopId: string) => void;
  /** His sandwiches, for Claude's rating of each place. */
  views: SandwichView[];
  focusId: string | null;
  setFocus: (id: string | null) => void;
  canEdit: boolean;
  onSave?: (o: NewPlace) => Promise<void>;
  onClose: () => void;
}

export function DiscoverPanel({ me, locating, onLocate, miles, setMiles, load, error, retry, places, saved, onShop, views, focusId, setFocus, canEdit, onSave, onClose }: Props) {
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [sort, setSort] = useState<NewSort>('distance');
  const focused = places.find((p) => p.id === focusId) ?? null;
  const focusedSaved = saved.find((w) => `shop:${w.shop.shop_id}` === focusId) ?? null;
  const pickPool = discoverPool(places, saved);
  const pick = () => pickDiscover(places, saved, focusId, setFocus, onShop);

  const save = async (o: NewPlace) => {
    if (!onSave) return;
    setSaving(o.id);
    setSaveError('');
    try { await onSave(o); setFocus(null); } catch (e) { setSaveError((e as Error).message); } finally { setSaving(null); }
  };

  const guesses = useMemo(() => new Map(places.map((o) => [o.id, predictShopScore(placeAsShop(o), views)])), [places, views]);
  const sorted = useMemo(() => sortNewPlaces(places, sort, (o) => guesses.get(o.id)?.score ?? null), [places, sort, guesses]);
  const row = (o: NewPlace) => (
    <>
      <GuessBadge p={guesses.get(o.id) ?? null} name={o.name} />
      <div class="shop-row-body">
        <strong>{o.name}</strong>
        <div class="muted small">{[o.kind, formatKm(o.km), o.address].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="discover-actions">
        <a href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">Map</a>
        {/^https?:\/\//.test(o.website) && <a href={o.website} target="_blank" rel="noopener noreferrer">Website</a>}
        {canEdit && onSave && (
          <button type="button" class="link" disabled={saving === o.id} onClick={() => save(o)} data-testid="discover-save">
            {saving === o.id ? 'Saving…' : '+ Want to try'}
          </button>
        )}
      </div>
    </>
  );

  const savedRow = ({ shop, km }: { shop: Shop; km: number }) => (
    <>
      <GuessBadge p={predictShopScore(shop, views)} name={shop.name} />
      <div class="shop-row-body">
        <a class="shop-row-name" href={href({ name: 'shop', id: shop.shop_id })}>{shop.name}</a>
        <div class="muted small">{['On your want-to-try list', formatKm(km), shop.wishlist_note].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="discover-actions">
        <a href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Map</a>
      </div>
    </>
  );

  return (
    <section class="discover" data-testid="discover" aria-label="Find something new">
      <div class="discover-head">
        <h2>Something new nearby</h2>
        <button type="button" class="shop-card-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div class="discover-controls">
        <div class="segmented" role="group" aria-label="How far">
          {RADII_MI.map((m) => (
            <button key={m} type="button" class={m === miles ? 'on' : undefined} aria-pressed={m === miles} onClick={() => setMiles(m)}>{m} mi</button>
          ))}
        </div>
        {pickPool.length > 0 && (
          <button type="button" class="button" data-testid="discover-pick" onClick={pick}>🎲 Pick one for me</button>
        )}
      </div>
      <p class="muted small" data-testid="discover-status">
        {!me && (locating ? 'Finding where you are…' : <>Location is off. <button type="button" class="link" onClick={onLocate}>Use my location</button></>)}
        {me && load === 'loading' && 'Looking for sandwich shops and delis around you…'}
        {me && load === 'error' && <>Couldn't search: {error} <button type="button" class="link" onClick={retry}>Retry</button></>}
        {me && load === 'done' && (places.length
          ? `${places.length} local spot${places.length === 1 ? '' : 's'} within ${miles} mi you haven't tried or saved`
          : `Nothing new within ${miles} mi`)}
        {me && load === 'done' && (saved.length ? `, plus ${saved.length} from your want-to-try list.` : '.')}
        {me && load === 'done' && !places.length && !saved.length && miles < RADII_MI[RADII_MI.length - 1] && ' Try a wider circle.'}
      </p>
      {focused && (
        <div class="discover-pick" data-testid="discover-focus">
          <div class="discover-pick-row">{row(focused)}</div>
        </div>
      )}
      {focusedSaved && (
        <div class="discover-pick" data-testid="discover-focus">
          <div class="discover-pick-row">{savedRow(focusedSaved)}</div>
        </div>
      )}
      {saveError && <p class="error" role="alert">{saveError}</p>}
      {places.length > 1 && <div class="new-sort-row"><NewSortSelect sort={sort} setSort={setSort} hasMe={!!me} /></div>}
      {places.length > 0 && (
        <ul class="discover-list">
          {sorted.map((o) => (
            <li key={o.id} class={`discover-item${o.id === focusId ? ' discover-item-on' : ''}`} data-testid="discover-item"
              onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) setFocus(o.id); }}>
              {row(o)}
            </li>
          ))}
        </ul>
      )}
      {saved.length > 0 && (
        <>
          <h3 class="discover-sub">From your want-to-try list</h3>
          <ul class="discover-list">
            {saved.map((w) => (
              <li key={w.shop.shop_id} class={`discover-item${`shop:${w.shop.shop_id}` === focusId ? ' discover-item-on' : ''}`} data-testid="discover-saved"
                onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) { setFocus(`shop:${w.shop.shop_id}`); onShop(w.shop.shop_id); } }}>
                {savedRow(w)}
              </li>
            ))}
          </ul>
        </>
      )}
      {load === 'done' && (
        <p class="muted small">New spots are local only, with chains left out. They come from OpenStreetMap, so some may be missing or closed.</p>
      )}
    </section>
  );
}

/** A status pill over the map while "Find something new" is on, so the search shows right where he tapped. */
export function DiscoverMapStatus({ me, locating, onLocate, miles, load, retry, newCount, savedCount, onPick }: {
  me: LatLng | null; locating: boolean; onLocate: () => void; miles: number; load: 'idle' | 'loading' | 'done' | 'error';
  retry: () => void; newCount: number; savedCount: number; onPick: () => void;
}) {
  const toList = () => document.querySelector('[data-testid="discover"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  let body;
  if (!me && locating) body = <><span class="spinner" aria-hidden="true" />Finding where you are…</>;
  else if (!me) body = <>Location is off. <button type="button" class="link" onClick={onLocate}>Use my location</button></>;
  else if (load === 'loading' || load === 'idle') body = <><span class="spinner" aria-hidden="true" />Searching for sandwich shops within {miles} mi…</>;
  else if (load === 'error') body = <>Search failed. <button type="button" class="link" onClick={retry}>Retry</button></>;
  else if (!newCount && !savedCount) body = <>Nothing new within {miles} mi. <button type="button" class="link" onClick={toList}>Widen</button></>;
  else {
    body = (
      <>
        <span><strong>{newCount}</strong> new{savedCount ? <> · <strong>{savedCount}</strong> want to try</> : null}</span>
        <button type="button" class="link" onClick={onPick}>🎲 Pick</button>
        <button type="button" class="link" onClick={toList}>List</button>
      </>
    );
  }
  const busy = locating && !me ? 'Finding where you are…' : me && (load === 'loading' || load === 'idle') ? `Searching within ${miles} mi…` : '';
  return (
    <>
      {busy && (
        <div class="map-busy" data-testid="discover-busy" aria-hidden="true">
          <span class="spinner spinner-lg" />
          <span>{busy}</span>
        </div>
      )}
      <div class="map-status" role="status" aria-live="polite" data-testid="discover-map-status">{body}</div>
    </>
  );
}

/** Areas mode: says on the map that the area's new shops are still loading, then how many turned up. */
export function AreaMapStatus({ area, state, newCount, retry }: {
  area: string; state: 'loading' | 'done' | 'error'; newCount: number; retry: () => void;
}) {
  let body;
  if (state === 'loading') body = <><span class="spinner" aria-hidden="true" />Finding new shops in {area}…</>;
  else if (state === 'error') body = <>Couldn't search {area}. <button type="button" class="link" onClick={retry}>Retry</button></>;
  else body = <span><strong>{newCount}</strong> new in {area}</span>;
  return (
    <>
      {state === 'loading' && (
        <div class="map-busy" data-testid="area-busy" aria-hidden="true">
          <span class="spinner spinner-lg" />
          <span>Finding new shops…</span>
        </div>
      )}
      <div class="map-status" role="status" aria-live="polite" data-testid="area-map-status">{body}</div>
    </>
  );
}

export type NewSort = 'distance' | 'rating';

/** New spots nearest first, or by Claude's projected rating (unrated last); ties by name. */
export function sortNewPlaces<T extends NewPlace>(list: T[], sort: NewSort, guessOf: (o: T) => number | null): T[] {
  const rated = (o: T) => guessOf(o) ?? -1;
  return [...list].sort((a, b) => (sort === 'rating' ? rated(b) - rated(a) : a.km - b.km) || a.name.localeCompare(b.name));
}

export function NewSortSelect({ sort, setSort, hasMe }: { sort: NewSort; setSort: (s: NewSort) => void; hasMe: boolean }) {
  return (
    <label class="option new-sort">Sort
      <select value={sort} data-testid="new-sort" onChange={(e) => setSort((e.target as HTMLSelectElement).value as NewSort)}>
        <option value="distance" disabled={!hasMe}>Distance</option>
        <option value="rating">Claude's rating</option>
      </select>
    </label>
  );
}
