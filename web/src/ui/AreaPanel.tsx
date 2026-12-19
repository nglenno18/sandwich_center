import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AreaItem, AreaSort } from '../domain/areaList';
import type { OtherShop } from '../domain/area';
import { groupViews, sortViews } from '../domain/logic';
import { predictShopScore } from '../domain/predict';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import type { ChainFlag } from '../domain/api-types';
import { CardList } from './CardList';
import { FlagChainButton, googleMapsUrl, NewSortSelect, placeAsShop, sortNewPlaces, type NewSort } from './Discover';
import { directionsUrl, formatKm, googleSearchUrl } from './format';
import { href } from './route';
import { GuessBadge } from './ShopList';
import type { NewPlace } from '../domain/nearby';

/** Horizontal, scrollable pills: one area at a time. */
export function AreaPills({ areas, active, onPick, sort, setSort }: {
  areas: AreaItem[]; active: string | null; onPick: (name: string) => void; sort: AreaSort; setSort: (s: AreaSort) => void;
}) {
  // An area opened from a link (Stats) may be far down the row: bring its pill into view.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [active]);
  return (
    <div class="area-bar">
      <div class="area-pills" role="tablist" aria-label="Areas" data-testid="area-pills" ref={row}>
        {areas.map((a) => (
          <button key={a.name} type="button" role="tab" aria-selected={a.name === active} class={`chip${a.name === active ? ' chip-on' : ''}`}
            onClick={(e) => { onPick(a.name); (e.currentTarget as HTMLElement).scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>
            {a.name}
          </button>
        ))}
      </div>
      <div class="area-sort segmented" role="group" aria-label="Order areas">
        <button type="button" class={sort === 'az' ? 'on' : undefined} aria-pressed={sort === 'az'} onClick={() => setSort('az')}>A–Z</button>
        <button type="button" class={sort === 'ns' ? 'on' : undefined} aria-pressed={sort === 'ns'} onClick={() => setSort('ns')} title="North to south">N→S</button>
      </div>
    </div>
  );
}

/** Everything in one area: sandwiches he's had there, shops he wants to try, and new local spots. */
export function AreaContents({ area, views, wish, others, chains = [], onSave, inView = false, onBackToArea, othersState, retry, me, selectedShop, onShop, onPlace, onFlagChain }: {
  area: string; views: SandwichView[]; wish: Shop[]; others: NewPlace[]; chains?: NewPlace[]; onSave?: (o: NewPlace) => Promise<void>; inView?: boolean; onBackToArea?: () => void; othersState: 'loading' | 'done' | 'error'; retry: () => void;
  me: LatLng | null; selectedShop: string | null; onShop: (id: string) => void; onPlace: (id: string) => void;
  onFlagChain?: (name: string) => Promise<ChainFlag['status']>;
}) {
  const [chainMsg, setChainMsg] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [sort, setSort] = useState<NewSort>(me ? 'distance' : 'rating');
  const newSort: NewSort = me ? sort : 'rating';
  const guesses = useMemo(() => new Map(others.map((o) => [o.id, predictShopScore(placeAsShop(o), views)])), [others, views]);
  const sortedOthers = useMemo(() => sortNewPlaces(others, newSort, (o) => guesses.get(o.id)?.score ?? null), [others, newSort, guesses]);
  const save = async (o: NewPlace) => {
    if (!onSave) return;
    setSaving(o.id);
    setSaveError('');
    try { await onSave(o); } catch (e) { setSaveError((e as Error).message); } finally { setSaving(null); }
  };
  const eaten = views.filter((v) => v.shop?.geography === area);
  const groups = groupViews(sortViews(eaten, 'score'), 'shop');
  return (
    <section class="area-contents" data-testid="area-contents">
      <h2 class="area-head">{area}</h2>
      <h3 class="discover-sub">Eaten here · {eaten.length}</h3>
      {eaten.length ? <CardList groups={groups} me={me} selectedShop={selectedShop} context={area} /> : <p class="muted small">No sandwiches logged here yet.</p>}

      {wish.length > 0 && (
        <>
          <h3 class="discover-sub">Want to try · {wish.length}</h3>
          <ul class="shop-rows">
            {wish.map((shop) => (
              <li key={shop.shop_id} class="shop-row" data-testid="area-wish" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) onShop(shop.shop_id); }}>
                <GuessBadge p={predictShopScore(shop, views)} name={shop.name} />
                <div class="shop-row-body">
                  <a class="shop-row-name" href={href({ name: 'shop', id: shop.shop_id })}>{shop.name}</a>
                  {shop.wishlist_note && <div class="small">{shop.wishlist_note}</div>}
                </div>
                <a class="shop-row-go small" href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Map</a>
              </li>
            ))}
          </ul>
        </>
      )}

      <div class="area-new-head">
        <h3 class="discover-sub">{inView ? 'New in this map view' : 'New here'}{othersState === 'done' ? ` · ${others.length}` : ''}</h3>
        {others.length > 1 && <NewSortSelect sort={newSort} setSort={setSort} hasMe={!!me} />}
      </div>
      {inView && onBackToArea && <p class="small"><button type="button" class="link" onClick={onBackToArea} data-testid="back-to-area">Back to just {area}</button></p>}
      {othersState === 'loading' && <p class="muted small"><span class="spinner" aria-hidden="true" /> Looking for local sandwich shops {inView ? 'in this map view' : 'here'}…</p>}
      {othersState === 'error' && <p class="muted small">Couldn't search here. <button type="button" class="link" onClick={retry}>Retry</button></p>}
      {othersState === 'done' && !others.length && <p class="muted small">No other local sandwich shops found here.</p>}
      {others.length > 0 && (
        <ul class="shop-rows">
          {sortedOthers.map((o: OtherShop & { km: number }) => (
            <li key={o.id} class="shop-row" data-testid="area-new" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) onPlace(o.id); }}>
              <GuessBadge p={guesses.get(o.id) ?? null} name={o.name} />
              <div class="shop-row-body">
                <strong><a class="place-name" href={googleSearchUrl(o)} target="_blank" rel="noopener noreferrer" data-testid="place-google">{o.name}</a></strong>
                <div class="muted small">{[o.kind, formatKm(me ? o.km : null), o.address].filter(Boolean).join(' · ')}</div>
              </div>
              <div class="discover-actions">
                <a class="small" href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">Map</a>
                {onSave && (
                  <button type="button" class="link" disabled={saving === o.id} onClick={() => save(o)} data-testid="area-save">
                    {saving === o.id ? 'Saving…' : '+ Want to try'}
                  </button>
                )}
                {onFlagChain && <FlagChainButton name={o.name} onFlag={onFlagChain} onNote={setChainMsg} />}
                {onFlagChain && <FlagChainButton kind="noSandwiches" name={o.name} onFlag={onFlagChain} onNote={setChainMsg} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {saveError && <p class="error" role="alert">{saveError}</p>}
      {chainMsg && <p class="small chain-note" role="status" data-testid="chain-note">{chainMsg}</p>}
      {chains.length > 0 && (
        <details class="area-chains" data-testid="area-chains">
          <summary class="discover-sub">Chains here · {chains.length}</summary>
          <ul class="shop-rows">
            {chains.map((o) => (
              <li key={o.id} class="shop-row" data-testid="area-chain">
                <div class="shop-row-body">
                  <strong><a class="place-name" href={googleSearchUrl(o)} target="_blank" rel="noopener noreferrer" data-testid="place-google">{o.name}</a></strong>
                  <div class="muted small">{[formatKm(me ? o.km : null), o.address].filter(Boolean).join(' · ')}</div>
                </div>
                <a class="shop-row-go small" href={googleMapsUrl(o)} target="_blank" rel="noopener noreferrer">Map</a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
