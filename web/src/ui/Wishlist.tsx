import { useState } from 'preact/hooks';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { sortWishlist } from '../domain/logic';
import { predictShopScore } from '../domain/predict';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { directionsUrl, formatKm } from './format';
import { href } from './route';
import { ShopFields } from './ShopFields';

function AddShop({ onAdd, geocode }: { onAdd: (s: ShopInput) => Promise<void>; geocode: (q: string) => Promise<GeocodeResult> }) {
  const [open, setOpen] = useState(false);
  const [shop, setShop] = useState<ShopInput>({ chain: 'local' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open) return <button type="button" class="button" onClick={() => setOpen(true)}>Add a shop</button>;
  return (
    <form class="form" data-testid="add-shop" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try {
        await onAdd({ ...shop, status: 'wishlist' });
        setShop({ chain: 'local' });
        setOpen(false);
      } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
    }}>
      <ShopFields shop={shop} setShop={setShop} geocode={geocode} />
      <label class="field"><span>Why (optional)</span>
        <input value={shop.wishlist_note ?? ''} onInput={(e) => setShop({ ...shop, wishlist_note: (e.target as HTMLInputElement).value })} /></label>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="form-actions">
        <button type="submit" class="button" disabled={busy}>{busy ? 'Saving…' : 'Add to list'}</button>
        <button type="button" class="link" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

export function Wishlist({ shops, views = [], me, onNearMe, locating, canEdit, onAddShop, geocode }: {
  shops: Shop[]; views?: SandwichView[]; me: LatLng | null; onNearMe: () => void; locating: boolean; canEdit: boolean;
  onAddShop?: (s: ShopInput) => Promise<void>; geocode?: (q: string) => Promise<GeocodeResult>;
}) {
  const list = sortWishlist(shops, me);
  return (
    <section class="page">
      <div class="page-head">
        <h1>Want to try</h1>
        <button type="button" class="link" onClick={onNearMe} disabled={locating}>{locating ? 'Locating…' : me ? 'Sorted by distance' : 'Sort by distance'}</button>
      </div>
      {canEdit && onAddShop && geocode && <AddShop onAdd={onAddShop} geocode={geocode} />}
      {list.length === 0 && <p class="empty">Nothing on the list.</p>}
      <ul class="wishlist">
        {list.map(({ shop, km }) => (
          <li key={shop.shop_id} class="wish" data-testid="wish">
            <div>
              <strong><a href={href({ name: 'shop', id: shop.shop_id })}>{shop.name}</a></strong>
              <div class="muted">{[shop.geography, formatKm(km)].filter(Boolean).join(' · ')}</div>
              {shop.wishlist_note && <div>{shop.wishlist_note}</div>}
              {(() => {
                const g = predictShopScore(shop, views);
                return g && <div class="wish-guess" data-testid="wish-guess">Claude's rating for you: <strong>{g.score.toFixed(1)}</strong> <span class="muted">({g.confidence} confidence)</span></div>;
              })()}
            </div>
            <div class="wish-actions">
              <a href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Map</a>
              {canEdit && <a href={href({ name: 'add', shopId: shop.shop_id })}>Log a sandwich</a>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
