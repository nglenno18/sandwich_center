import { useMemo, useState } from 'preact/hooks';
import { distanceKm } from '../domain/logic';
import { predictShopScore, type Prediction } from '../domain/predict';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { directionsUrl, formatKm, scoreColor, scoreTextColor } from './format';
import { href } from './route';

/** Claude's rating as a dotted badge: the score he'd likely give a shop he hasn't tried. */
export function GuessBadge({ p }: { p: Prediction | null }) {
  if (!p) return <span class="claude-score claude-score-none" title="Not enough scored sandwiches to guess">–</span>;
  return (
    <span class="claude-score" style={{ background: scoreColor(p.score), color: scoreTextColor(p.score) }}
      title={`Claude's rating for you · ${p.confidence} confidence`}>{p.score.toFixed(1)}</span>
  );
}

type Sort = 'rating' | 'distance' | 'name';

/** The home list while "Want to try" is on: his want-to-try shops with Claude's rating, distance and note. */
export function WishShopList({ shops, views, me, selectedShop, onSelect }: {
  shops: Shop[]; views: SandwichView[]; me: LatLng | null; selectedShop: string | null; onSelect: (shopId: string) => void;
}) {
  const [sort, setSort] = useState<Sort>('rating');
  const rows = useMemo(() => {
    const list = shops.filter((s) => s.status === 'wishlist').map((shop) => ({
      shop,
      guess: predictShopScore(shop, views),
      km: me && shop.lat != null && shop.lng != null ? distanceKm(me, { lat: shop.lat, lng: shop.lng }) : null,
    }));
    const by = {
      rating: (a: typeof list[0], b: typeof list[0]) => (b.guess?.score ?? -1) - (a.guess?.score ?? -1),
      distance: (a: typeof list[0], b: typeof list[0]) => (a.km ?? Infinity) - (b.km ?? Infinity),
      name: () => 0,
    }[sort];
    return list.sort((a, b) => by(a, b) || a.shop.name.localeCompare(b.shop.name));
  }, [shops, views, me, sort]);

  return (
    <section class="shop-list" data-testid="wish-list">
      <div class="shop-list-head">
        <h2>Want to try <span class="muted">· {rows.length}</span></h2>
        <label class="option">Sort
          <select value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)}>
            <option value="rating">Claude's rating</option>
            <option value="distance" disabled={!me}>Distance</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>
      {!rows.length && <p class="empty">Nothing on the list yet.</p>}
      <ul class="shop-rows">
        {rows.map(({ shop, guess, km }) => (
          <li key={shop.shop_id} class={`shop-row${shop.shop_id === selectedShop ? ' shop-row-on' : ''}`} data-testid="wish-row"
            onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) onSelect(shop.shop_id); }}>
            <GuessBadge p={guess} />
            <div class="shop-row-body">
              <a class="shop-row-name" href={href({ name: 'shop', id: shop.shop_id })}>{shop.name}</a>
              <div class="muted small">{[shop.geography, shop.chain === 'chain' ? 'Chain' : 'Local', formatKm(km)].filter(Boolean).join(' · ')}</div>
              {shop.wishlist_note && <div class="small">{shop.wishlist_note}</div>}
              {guess && <div class="muted small">Claude's rating for you · {guess.confidence} confidence</div>}
            </div>
            <a class="shop-row-go small" href={directionsUrl(shop)} target="_blank" rel="noopener noreferrer">Map</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
