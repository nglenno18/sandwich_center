import { Pickup, QuickFilter } from './Pickup';
import { pickupEnd } from '../domain/pickup';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { fetchSandwichPlaces } from '../data/osm';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { markChains, type Bbox, type OtherShop } from '../domain/area';
import { useChainNames } from '../data/chains';
import type { ChainFlag } from '../domain/api-types';
import { ChainReview } from './ChainReview';
import { boxGeometry, newPlacesInBox, newPlacesNear, pickOne, RADII_MI, searchArea, type NewPlace, type RadiusMi } from '../domain/nearby';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { directionsUrl, formatKm, googleMapsUrl, googleSearchUrl } from './format';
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
export function useDiscover(on: boolean, me: LatLng | null, miles: RadiusMi, shops: Shop[], box: Bbox | null = null) {
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [attempt, setAttempt] = useState(0);
  // "Search this area" looks in the map view; otherwise in the circle around him.
  const area = useMemo(() => (!on ? null : box ? { geometry: boxGeometry(box), approximate: true, source: '' }
    : me ? searchArea(me, miles) : null), [on, me, miles, box]);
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
  const chains = useChainNames();
  const places = useMemo(() => {
    if (load.state !== 'done') return [];
    const found = markChains(load.found, chains);
    return box ? newPlacesInBox(found, box, me, shops) : me ? newPlacesNear(found, me, miles, shops) : [];
  }, [load, me, miles, shops, box, chains]);
  return { load: load.state, error: load.state === 'error' ? load.message : '', places, retry: () => setAttempt((n) => n + 1) };
}

/** A new place as a shop row, so Claude's rating can score it like his own shops (local, at its spot). */
export function placeAsShop(o: OtherShop): Shop {
  return {
    shop_id: o.id, name: o.name, status: 'wishlist', address: o.address, lat: o.lat, lng: o.lng, geography: '', area_type: '',
    chain: 'local', chain_override: false, location_confirmed: false, wishlist_note: '',
  };
}

export { googleMapsUrl } from './format';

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
  quick?: boolean;
  toggleQuick?: () => void;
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
  /** Showing a "Search this area" search of the map view instead of the circle around him. */
  inView?: boolean;
  /** What the searched box is, e.g. "Oak Park" after he typed it, or "this map view". */
  inViewLabel?: string;
  /** Move the map to a typed place and search there; false when it can't be found. */
  onGoTo?: (q: string) => Promise<boolean>;
  /** Look up shops by name around him; resolves to how many new ones turned up. */
  onFindShop?: (q: string) => Promise<number>;
  /** The last name lookup and what it found (shops already on his lists left out). */
  named?: { q: string; places: NewPlace[] } | null;
  onClearNamed?: () => void;
  /** All his shops, so a typed name can jump straight to one he already has. */
  myShops?: Shop[];
  /** Flag a shop as a chain (signed in only). */
  onFlagChain?: (name: string) => Promise<ChainFlag['status']>;
  /** The owner's review of everyone's chain flags. */
  chainReview?: { load: () => Promise<ChainFlag[]>; review: (f: ChainFlag, approve: boolean) => Promise<void> };
}

export type FlagKind = 'chain' | 'noSandwiches';

/** What happened after a flag, for the note under the list. */
export function chainNote(name: string, status: ChainFlag['status'], kind: FlagKind = 'chain'): string {
  if (status === 'approved') return kind === 'chain' ? `${name} is hidden as a chain.` : `${name} is hidden: no sandwiches there.`;
  if (status === 'pending') return `${name} is hidden for you. The app's owner will review your flag.`;
  return kind === 'chain' ? `The app's owner kept ${name} as a local shop.` : `The app's owner kept ${name} on the map.`;
}

/**
 * "Chain?" or "No sandwiches?" on a new spot: hides it, or asks the owner to. Both use the same hide list in the
 * owner's Sheet (the Chains tab), which leaves out every place with that name.
 */
export function FlagChainButton({ name, onFlag, onNote, kind = 'chain' }: {
  name: string; onFlag: (name: string) => Promise<ChainFlag['status']>; onNote: (note: string) => void; kind?: FlagKind;
}) {
  const [busy, setBusy] = useState(false);
  const label = kind === 'chain' ? 'Chain?' : 'No sandwiches?';
  return (
    <button type="button" class="link small" disabled={busy} data-testid={kind === 'chain' ? 'flag-chain' : 'flag-no-sandwiches'}
      title={kind === 'chain' ? "Flag as a chain, so it's left out" : "Flag as having no sandwiches, so it's left out"}
      onClick={async () => {
        setBusy(true);
        try { onNote(chainNote(name, await onFlag(name), kind)); } catch (e) { onNote(`Couldn't flag ${name}: ${(e as Error).message}`); setBusy(false); }
      }}>
      {busy ? 'Flagging…' : label}
    </button>
  );
}

export function DiscoverPanel({ quick = false, toggleQuick, me, locating, onLocate, miles, setMiles, load, error, retry, places, saved, onShop, views, focusId, setFocus, canEdit, onSave, onClose, inView = false, inViewLabel = 'this map view', onGoTo, onFindShop, named = null, onClearNamed, myShops = [], onFlagChain, chainReview }: Props) {
  const [chainMsg, setChainMsg] = useState('');
  // Typing narrows the list by name, kind, cuisine or address; "Go to" moves the map to a place and searches there.
  const [query, setQuery] = useState('');
  const [going, setGoing] = useState(false);
  const [goError, setGoError] = useState('');
  const findShop = async () => {
    const q = query.trim();
    if (!q || !onFindShop) return;
    setGoing(true);
    setGoError('');
    try {
      const n = await onFindShop(q);
      if (n) setQuery('');
      else setGoError(`No new spots named "${q}" nearby.`);
    } catch (e) { setGoError(`Couldn't search: ${(e as Error).message}`); } finally { setGoing(false); }
  };
  // Enter: a shop by that name first, else a place by that name.
  const enter = async () => {
    const q = query.trim();
    if (!q) return;
    setGoing(true);
    setGoError('');
    try {
      if (onFindShop && await onFindShop(q)) { setQuery(''); return; }
      if (onGoTo && await onGoTo(q)) { setQuery(''); return; }
      setGoError(`Couldn't find a shop or place called "${q}".`);
    } catch (e) { setGoError(`Couldn't search: ${(e as Error).message}`); } finally { setGoing(false); }
  };
  const goTo = async () => {
    const q = query.trim();
    if (!q || !onGoTo) return;
    setGoing(true);
    setGoError('');
    try {
      if (await onGoTo(q)) setQuery('');
      else setGoError(`Couldn't find "${q}" on the map.`);
    } catch (e) { setGoError((e as Error).message); } finally { setGoing(false); }
  };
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

  const guesses = useMemo(() => new Map([...places, ...(named?.places ?? [])].map((o) => [o.id, predictShopScore(placeAsShop(o), views)])), [places, named, views]);
  const savedGuesses = useMemo(() => new Map(saved.map((w) => [w.shop.shop_id, predictShopScore(w.shop, views)])), [saved, views]);
  const namedIdsRef = useMemo(() => new Set((named?.places ?? []).map((p) => p.id)), [named]);
  // New spots and his want-to-trys in one list, so a spot he saves stays where it was.
  type Item = { id: string; name: string; km: number; place?: NewPlace; wish?: { shop: Shop; km: number } };
  const items = useMemo<Item[]>(() => [
    ...places.filter((o) => !justSaved.some((j) => j.id === o.id) && !namedIdsRef.has(o.id)).map((o) => ({ id: o.id, name: o.name, km: o.km, place: o })),
    ...saved.map((w) => ({ id: `shop:${w.shop.shop_id}`, name: w.shop.name, km: w.km, wish: w })),
    ...justSaved.filter((o) => !quick && !saved.some((w) => w.shop.name === o.name))
      .map((o) => ({ id: o.id, name: o.name, km: o.km, wish: { shop: placeAsShop(o), km: o.km } })),
  ], [places, saved, justSaved, namedIdsRef, quick]);
  const scoreOf = (it: Item) => (it.place ? guesses.get(it.id)?.score : savedGuesses.get(it.wish!.shop.shop_id)?.score) ?? null;
  const needle = query.trim().toLowerCase();
  const matches = (it: Item) => !needle || [it.name, it.place?.kind, it.place?.cuisine, it.place?.address, it.wish?.shop.address, it.wish?.shop.wishlist_note]
    .some((t) => (t ?? '').toLowerCase().replace(/_/g, ' ').includes(needle));
  const sorted = sortNewPlaces(items.filter(matches), sort, scoreOf);
  if (sort === 'pickup') sorted.sort((a, b) => pickupEnd(a.place) - pickupEnd(b.place));
  const mine = needle.length >= 2 ? myShops.filter((sh) => sh.name.toLowerCase().includes(needle) && !items.some((it) => it.wish?.shop.shop_id === sh.shop_id)).slice(0, 5) : [];
  const toggle = (id: string) => setFocus(id === focusId ? null : id);

  useEffect(() => {
    if (focusId) document.querySelector(`[data-item="${CSS.escape(focusId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusId]);

  const row = (o: NewPlace) => (
    <>
      <span class="mode-key mode-key-new row-key" title="New spot" aria-hidden="true">✦</span>
      <GuessBadge p={guesses.get(o.id) ?? null} name={o.name} />
      <div class="shop-row-body">
        <strong><a class="place-name" href={googleSearchUrl(o)} target="_blank" rel="noopener noreferrer" data-testid="place-google">{o.name}</a></strong>
        <Pickup place={o} />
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
    const cuisine = (o.cuisine ?? '').split(';').map((c) => c.trim().replace(/_/g, ' ')).filter(Boolean).join(', ');
    return (
      <div class="discover-details" data-testid="discover-details">
        <dl>
          {cuisine && <><dt>Serves</dt><dd>{cuisine}</dd></>}
          <dt>Address</dt><dd>{o.address ? <a href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">{o.address}</a> : <span class="muted">Not listed</span>}{o.km ? ` · ${formatKm(o.km)}` : ''}</dd>
          {o.hours && <><dt>Hours</dt><dd>{o.hours}</dd></>}
          {o.phone && <><dt>Phone</dt><dd><a href={`tel:${o.phone.replace(/[^+\d]/g, '')}`}>{o.phone}</a></dd></>}
          {/^https?:\/\//.test(o.website) && <><dt>Website</dt><dd><a href={o.website} target="_blank" rel="noopener noreferrer">{o.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></dd></>}
        </dl>
        <div class="discover-detail-links">
          {o.source === 'google'
            ? <span class="muted small">Found on Google</span>
            : <a class="small" href={`https://www.openstreetmap.org/${o.id}`} target="_blank" rel="noopener noreferrer">Fix details on OpenStreetMap</a>}
          {onFlagChain && <> · <FlagChainButton name={o.name} onFlag={onFlagChain} onNote={setChainMsg} />
            {' · '}<FlagChainButton kind="noSandwiches" name={o.name} onFlag={onFlagChain} onNote={setChainMsg} /></>}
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
        <Pickup />
        <div class="muted small">{[formatKm(km), shop.address].filter(Boolean).join(' · ')}</div>
      </div>
      <div class="discover-actions">
        <span class="wish-tag" data-testid="discover-wish-tag">★ Want to try</span>
      </div>
    </>
  );

  const savedDetails = ({ shop }: { shop: Shop }) => {
    return (
      <div class="discover-details" data-testid="discover-details">
        <dl>
          <dt>Address</dt><dd>{shop.address ? <a href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">{shop.address}</a> : <span class="muted">Not listed</span>}</dd>
          {shop.wishlist_note && <><dt>Why</dt><dd>{shop.wishlist_note}</dd></>}
        </dl>
        <div class="discover-detail-links">
          <a class="small" href={href({ name: 'shop', id: shop.shop_id })}>Open shop page</a>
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
            <button key={m} type="button" class={m === miles && !inView ? 'on' : undefined} aria-pressed={m === miles && !inView} onClick={() => setMiles(m)}>{m} mi</button>
          ))}
        </div>
        {pickPool.length > 0 && (
          <button type="button" class="button" data-testid="discover-pick" onClick={pick}>🎲 Pick one for me</button>
        )}
      </div>
      <p class="muted small" data-testid="discover-status">
        {inView ? <>
          {load === 'loading' && `Looking for sandwich shops and delis in ${inViewLabel}…`}
          {load === 'error' && <>Couldn't search: {error} <button type="button" class="link" onClick={retry}>Retry</button></>}
          {load === 'done' && `${places.length} local spot${places.length === 1 ? '' : 's'} in ${inViewLabel} you haven't tried or saved${saved.length ? `, plus ${saved.length} from your want-to-try list` : ''}. `}
          <button type="button" class="link" onClick={() => setMiles(miles)} data-testid="back-to-circle">Back to around me</button>
        </> : <>
          {!me && (locating ? 'Finding where you are…' : <>Location is off. <button type="button" class="link" onClick={onLocate}>Use my location</button></>)}
          {me && load === 'loading' && 'Looking for sandwich shops and delis around you…'}
          {me && load === 'error' && <>Couldn't search: {error} <button type="button" class="link" onClick={retry}>Retry</button></>}
          {me && load === 'done' && (places.length
            ? `${places.length} local spot${places.length === 1 ? '' : 's'} within ${miles} mi you haven't tried or saved`
            : `Nothing new within ${miles} mi`)}
          {me && load === 'done' && (saved.length ? `, plus ${saved.length} from your want-to-try list.` : '.')}
          {me && load === 'done' && !places.length && !saved.length && miles < RADII_MI[RADII_MI.length - 1] && ' Try a wider circle, or move the map and tap "Search this area".'}
        </>}
      </p>
      {toggleQuick && <QuickFilter active={quick} toggle={toggleQuick} />}
      {quick && named && !named.places.length && <p class="small">No quick pickup matches for “{named.q}”. Clear Quick pickup to see all matches.</p>}
      <form class="discover-search" role="search" onSubmit={(e) => { e.preventDefault(); if (needle && !sorted.length && !mine.length) void enter(); }}>
        <input type="search" class="search" placeholder="Search spots, or type a neighborhood or town" aria-label="Search new spots"
          value={query} onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setGoError(''); }} data-testid="discover-search" />
        {mine.length > 0 && (
          <ul class="discover-mine" data-testid="discover-mine">
            {mine.map((sh) => <li key={sh.shop_id}><a href={href({ name: 'shop', id: sh.shop_id })}>{sh.name}</a> <span class="muted small">· {sh.status === 'wishlist' ? 'on your want-to-try list' : 'you\'ve eaten here'}</span></li>)}
          </ul>
        )}
        {needle && onFindShop && (
          <button type="button" class="link discover-goto" disabled={going} onClick={findShop} data-testid="discover-find-shop">
            {going ? 'Searching…' : `Find shops named "${query.trim()}" →`}
          </button>
        )}
        {needle && onGoTo && (
          <button type="button" class="link discover-goto" disabled={going} onClick={goTo} data-testid="discover-goto">
            {going ? 'Finding…' : `Search the map around "${query.trim()}" →`}
          </button>
        )}
        {goError && <p class="error small" role="alert">{goError}</p>}
        {needle && !sorted.length && !goError && <p class="muted small" data-testid="discover-no-match">No spots here match "{query.trim()}".</p>}
      </form>
      {named && named.places.length > 0 && (
        <section class="discover-named" data-testid="discover-named">
          <div class="discover-named-head">
            <strong>Shops named "{named.q}"</strong>
            <button type="button" class="link small" onClick={onClearNamed}>Clear</button>
          </div>
          <ul class="discover-list">
            {named.places.map((o) => {
              const on = o.id === focusId;
              return (
                <li key={o.id} data-item={o.id} class={`discover-item${on ? ' discover-item-on' : ''}`} data-testid="discover-named-item" aria-expanded={on}
                  onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) toggle(o.id); }}>
                  <div class="discover-item-row">{row(o)}</div>{on && details(o)}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {saveError && <p class="error" role="alert">{saveError}</p>}
      {items.length > 1 && <div class="new-sort-row"><NewSortSelect sort={sort} setSort={setSort} hasMe={!!me} pickupSort /></div>}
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
      {chainMsg && <p class="small chain-note" role="status" data-testid="chain-note">{chainMsg}</p>}
      {chainReview && <ChainReview load={chainReview.load} review={chainReview.review} />}
      {load === 'done' && (
        <p class="muted small">New spots are local only, with chains left out. They come from OpenStreetMap and Google, so a few may be closed. Tap a name to look it up on Google, or the rest of a spot for more.</p>
      )}
    </section>
  );
}

/** A status pill over the map while "Find something new" is on, so the search shows right where he tapped. */
export function DiscoverMapStatus({ me, locating, onLocate, miles, load, retry, newCount, savedCount, onPick, inView = false }: {
  me: LatLng | null; locating: boolean; onLocate: () => void; miles: number; load: 'idle' | 'loading' | 'done' | 'error';
  retry: () => void; newCount: number; savedCount: number; onPick: () => void; inView?: boolean;
}) {
  const toList = () => document.querySelector('[data-testid="discover"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const where = inView ? 'in this map view' : `within ${miles} mi`;
  const needsMe = !inView && !me;
  const busyLoad = load === 'loading' || load === 'idle';
  let body;
  if (needsMe && locating) body = <><span class="spinner" aria-hidden="true" />Finding where you are…</>;
  else if (needsMe) body = <>Location is off. <button type="button" class="link" onClick={onLocate}>Use my location</button></>;
  else if (busyLoad) body = <><span class="spinner" aria-hidden="true" />Searching for sandwich shops {where}…</>;
  else if (load === 'error') body = <>Search failed. <button type="button" class="link" onClick={retry}>Retry</button></>;
  else if (!newCount && !savedCount) body = inView ? <>Nothing new in this map view.</> : <>Nothing new within {miles} mi. <button type="button" class="link" onClick={toList}>Widen</button></>;
  else {
    body = (
      <>
        <span><strong>{newCount}</strong> new{savedCount ? <> · <strong>{savedCount}</strong> want to try</> : null}{inView ? ' here' : ''}</span>
        <button type="button" class="link" onClick={onPick}>🎲 Pick</button>
        <button type="button" class="link" onClick={toList}>List</button>
      </>
    );
  }
  const busy = needsMe && locating ? 'Finding where you are…' : !needsMe && busyLoad ? (inView ? 'Searching this area…' : `Searching within ${miles} mi…`) : '';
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

export type NewSort = 'distance' | 'rating' | 'pickup';

/** New spots nearest first, or by Claude's projected rating (unrated last); ties by name. */
export function sortNewPlaces<T extends { km: number; name: string }>(list: T[], sort: NewSort, guessOf: (o: T) => number | null): T[] {
  const rated = (o: T) => guessOf(o) ?? -1;
  return [...list].sort((a, b) => (sort === 'rating' ? rated(b) - rated(a) : a.km - b.km) || a.name.localeCompare(b.name));
}

export function NewSortSelect({ sort, setSort, hasMe, pickupSort }: { pickupSort?: boolean; sort: NewSort; setSort: (s: NewSort) => void; hasMe: boolean }) {
  return (
    <label class="option new-sort">Sort
      <select value={sort} data-testid="new-sort" onChange={(e) => setSort((e.target as HTMLSelectElement).value as NewSort)}>
        <option value="distance" disabled={!hasMe}>Distance</option>
        <option value="rating">Projected rating</option>
        {pickupSort && <option value="pickup">Pickup time</option>}
      </select>
    </label>
  );
}
