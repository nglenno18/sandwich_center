import { useMemo, useState } from 'preact/hooks';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { shopSummary } from '../domain/edit';
import { mapPins, sortViews } from '../domain/logic';
import type { Shop, SandwichView } from '../domain/types';
import { CardList } from './CardList';
import { directionsUrl } from './format';
import { MapView } from './MapView';
import { href } from './route';
import { ShopFields } from './ShopFields';

function EditShop({ shop, onSave, geocode, onDone }: {
  shop: Shop; onSave: (s: ShopInput) => Promise<void>; geocode: (q: string) => Promise<GeocodeResult>; onDone: () => void;
}) {
  const [s, setS] = useState<ShopInput>(() => ({
    name: shop.name, address: shop.address, geography: shop.geography, chain: shop.chain, wishlist_note: shop.wishlist_note,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form class="form" data-testid="edit-shop" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try {
        await onSave({ ...s, shop_id: shop.shop_id, location_confirmed: true });
        onDone();
      } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
    }}>
      <ShopFields shop={s} setShop={setS} geocode={geocode} />
      {shop.status === 'wishlist' && (
        <label class="field"><span>Why you want to try it</span>
          <input value={s.wishlist_note ?? ''} onInput={(e) => setS({ ...s, wishlist_note: (e.target as HTMLInputElement).value })} /></label>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      <div class="form-actions">
        <button type="submit" class="button" disabled={busy}>{busy ? 'Saving…' : 'Save shop'}</button>
        <button type="button" class="link" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

/** Everything about one shop: where it is, and every sandwich tried there. */
export function ShopPage({ shop, views, canEdit, onSaveShop, geocode }: {
  shop: Shop; views: SandwichView[]; canEdit: boolean;
  onSaveShop?: (s: ShopInput) => Promise<void>; geocode?: (q: string) => Promise<GeocodeResult>;
}) {
  const [editing, setEditing] = useState(false);
  const items = useMemo(() => sortViews(views, 'score'), [views]);
  const pins = useMemo(() => mapPins([shop], views), [shop, views]);
  const sum = shopSummary(views);
  const sub = [shop.geography, shop.chain === 'chain' ? 'Chain' : 'Local'].filter(Boolean).join(' · ');
  const counts = [
    `${sum.sandwiches} sandwich${sum.sandwiches === 1 ? '' : 'es'} tried`,
    sum.visits > sum.sandwiches ? `${sum.visits} visits` : '',
    sum.avg != null && sum.sandwiches > 1 ? `avg ${sum.avg.toFixed(1)}` : '',
    sum.best != null && sum.sandwiches > 1 ? `best ${sum.best}` : '',
  ].filter(Boolean).join(' · ');

  return (
    <section class="page shop-page" data-testid="shop-page">
      <a class="back" href={href({ name: 'home' })}>← All sandwiches</a>
      <header class="detail-head">
        <div>
          <h1>{shop.name}</h1>
          <p class="muted">{sub}</p>
        </div>
      </header>

      {editing && onSaveShop && geocode ? (
        <EditShop shop={shop} onSave={onSaveShop} geocode={geocode} onDone={() => setEditing(false)} />
      ) : (
        <>
          <p>
            {shop.address || 'Address not confirmed'}{!shop.location_confirmed && ' (location to confirm)'}
            {' · '}<a href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
          </p>
          {shop.status === 'wishlist' && (
            <p><span class="tag">Want to try</span>{shop.wishlist_note ? ` ${shop.wishlist_note}` : ''}</p>
          )}
          {canEdit && (
            <p class="shop-actions">
              <a class="button" href={href({ name: 'add', shopId: shop.shop_id })}>Log a sandwich here</a>
              {onSaveShop && geocode && <button type="button" class="button button-secondary" onClick={() => setEditing(true)}>Edit shop</button>}
            </p>
          )}
        </>
      )}

      {pins.length > 0 && (
        <div class="shop-map"><MapView pins={pins} selectedShop={shop.shop_id} onSelect={() => {}} me={null} /></div>
      )}

      <h2>{items.length ? counts : 'Nothing tried here yet'}</h2>
      {items.length > 0 && <CardList groups={[{ label: '', items }]} me={null} selectedShop={null} />}
    </section>
  );
}
