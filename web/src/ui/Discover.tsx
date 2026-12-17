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
  // Spots he just saved, shown as want-to-trys until the reloaded list has them.
  const [justSaved, setJustSaved] = useState<NewPlace[]>([]);
  const pickPool = discoverPool(places, saved);
  const pick = () => pickDiscover(places, saved, focusId, setFocus, onShop);

  const save = async (o: NewPlace) => {
    if (!onSave) return;
    setSaving(o.id);
    setSaveError('');
    // The spot stays in the list: it comes back in the same place as one of his want-to-trys.
    try { await onSave(o); setJustSaved((j) => [...j, o]); } catch (e) { setSaveError((e as Error).message); } finally { setSaving(null); }
  };

  const guesses = useMemo(() => new Map(places.map((o) => [o.id, predictShopScore(placeAsShop(o), views)])), [places, views]);
  const savedGuesses = useMemo(() => new Map(saved.map((w) => [w.shop.shop_id, predictShopScore(w.shop, views)])), [saved, views]);
  // New spots and his want-to-trys in one list, so a spot he saves stays where it was.
  type Item = { id: string; name: string; km: number; place?: NewPlace; wish?: { shop: Shop; km: number } };
  const items = useMemo<Item[]>(() => [
    ...places.filter((o) => !justSaved.some((j) => j.id === o.id)).map((o) => ({ id: o.id, name: o.name, km: o.km, place: o })),
    ...saved.map((w) => ({ id: `shop:${w.shop.shop_id}`, name: w.shop.name, km: w.km, wish: w })),
    ...justSaved.filter((o) => !saved.some((w) => w.shop.name === o.name))
      .map((o) => ({ id: o.id, name: o.name, km: o.km, wish: { shop: placeAsShop(o), km: o.km } })),
  ], [places, saved, justSaved]);
  const scoreOf = (it: Item) => (it.place ? guesses.get(it.id)?.score : savedGuesses.get(it.wish!.shop.shop_id)?.score) ?? null;
  const sorted = sortNewPlaces(items, sort, scoreOf);
  const toggle = (id: string) => setFocus(id === focusId ? null : id);

  useEffect(() => {
    if (focusId) document.querySelector(`[data-item="${CSS.escape(focusId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusId]);

  const row = (o: NewPlace) => (
    <>
      <span class="mode-key mode-key-new row-key" title="New spot" aria-hidden="true">✦</span>
      <GuessBadge p={guesses.get(o.id) ?? null} name={o.name} />
      <div class="shop-row-body">
        <strong>{o.name}</strong>
        <div class="muted small">{[o.kind, formatKm(o.km), o.address].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="discover-actions">
        <a href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">Map</a>
        {canEdit && onSave && (
          <button type="button" class="link" disabled={saving === o.id} onClick={() => save(o)} data-testid="discover-save">
            {saving === o.id ? 'Saving…' : '+ Want to try'}
          </button>
        )}
      </div>
    </>
  );

  const details = (o: NewPlace) => {
    const g = guesses.get(o.id);
    const cuisine = (o.cuisine ?? '').split(';').map((c) => c.trim().replace(/_/g, ' ')).filter(Boolean).join(', ');
    return (
      <div class="discover-details" data-testid="discover-details">
        {g && <div class="discover-detail-rating"><GuessBadge p={g} name={o.name} label /></div>}
        <dl>
          {cuisine && <><dt>Serves</dt><dd>{cuisine}</dd></>}
          <dt>Address</dt><dd>{o.address ? <a href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">{o.address}</a> : <span class="muted">Not listed</span>}{o.km ? ` · ${formatKm(o.km)}` : ''}</dd>
          {o.hours && <><dt>Hours</dt><dd>{o.hours}</dd></>}
          {o.phone && <><dt>Phone</dt><dd><a href={`tel:${o.phone.replace(/[^+\d]/g, '')}`}>{o.phone}</a></dd></>}
          {/^https?:\/\//.test(o.website) && <><dt>Website</dt><dd><a href={o.website} target="_blank" rel="noopener noreferrer">{o.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></dd></>}
        </dl>
        <div class="discover-detail-links">
          <a class="button" href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
          <a class="small" href={`https://www.openstreetmap.org/${o.id}`} target="_blank" rel="noopener noreferrer">Fix details on OpenStreetMap</a>
        </div>
      </div>
    );
  };

  const savedRow = ({ shop, km }: { shop: Shop; km: number }) => (
    <>
      <span class="mode-key mode-key-wish row-key" title="On your want-to-try list" aria-hidden="true" />
      <GuessBadge p={savedGuesses.get(shop.shop_id) ?? null} name={shop.name} />
      <div class="shop-row-body">
        <strong>{shop.name}</strong>
        <div class="muted small">{[formatKm(km), shop.address].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="discover-actions">
        <span class="wish-tag" data-testid="discover-wish-tag">★ Want to try</span>
      </div>
    </>
  );

  const savedDetails = ({ shop }: { shop: Shop }) => {
    const g = savedGuesses.get(shop.shop_id);
    return (
      <div class="discover-details" data-testid="discover-details">
        {g && <div class="discover-detail-rating"><GuessBadge p={g} name={shop.name} label /></div>}
        <dl>
          <dt>Address</dt><dd>{shop.address ? <a href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">{shop.address}</a> : <span class="muted">Not listed</span>}</dd>
          {shop.wishlist_note && <><dt>Why</dt><dd>{shop.wishlist_note}</dd></>}
        </dl>
        <div class="discover-detail-links">
          <a class="button" href={href({ name: 'shop', id: shop.shop_id })}>Open shop page</a>
          <a class="small" href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Directions</a>
        </div>
      </div>
    );
  };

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
      {saveError && <p class="error" role="alert">{saveError}</p>}
      {items.length > 1 && <div class="new-sort-row"><NewSortSelect sort={sort} setSort={setSort} hasMe={!!me} /></div>}
      {items.length > 0 && (
        <ul class="discover-list">
          {sorted.map((it) => {
            const on = it.id === focusId;
            const inner = it.place ? <><div class="discover-item-row">{row(it.place)}</div>{on && details(it.place)}</>
              : <><div class="discover-item-row">{savedRow(it.wish!)}</div>{on && savedDetails(it.wish!)}</>;
            return (
              <li key={it.id} data-item={it.id} class={`discover-item${on ? ' discover-item-on' : ''}${it.wish ? ' discover-item-wish' : ''}`}
                data-testid={it.place ? 'discover-item' : 'discover-saved'} aria-expanded={on}
                onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) toggle(it.id); }}>
                {on ? <div data-testid="discover-focus">{inner}</div> : inner}
              </li>
            );
          })}
        </ul>
      )}
      {load === 'done' && (
        <p class="muted small">New spots are local only, with chains left out. They come from OpenStreetMap, so some may be missing or closed. Tap a spot for more.</p>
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
export function sortNewPlaces<T extends { km: number; name: string }>(list: T[], sort: NewSort, guessOf: (o: T) => number | null): T[] {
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
