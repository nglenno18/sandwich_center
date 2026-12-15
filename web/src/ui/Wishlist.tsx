import { sortWishlist } from '../domain/logic';
import type { LatLng, Shop } from '../domain/types';
import { directionsUrl, formatKm } from './format';
import { href } from './route';

export function Wishlist({ shops, me, onNearMe, locating, canEdit }: {
  shops: Shop[]; me: LatLng | null; onNearMe: () => void; locating: boolean; canEdit: boolean;
}) {
  const list = sortWishlist(shops, me);
  return (
    <section class="page">
      <div class="page-head">
        <h1>Want to try</h1>
        <button type="button" class="link" onClick={onNearMe} disabled={locating}>{locating ? 'Locating…' : me ? 'Sorted by distance' : 'Sort by distance'}</button>
      </div>
      {list.length === 0 && <p class="empty">Nothing on the list.</p>}
      <ul class="wishlist">
        {list.map(({ shop, km }) => (
          <li key={shop.shop_id} class="wish" data-testid="wish">
            <div>
              <strong>{shop.name}</strong>
              <div class="muted">{[shop.geography, formatKm(km)].filter(Boolean).join(' · ')}</div>
              {shop.wishlist_note && <div>{shop.wishlist_note}</div>}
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
