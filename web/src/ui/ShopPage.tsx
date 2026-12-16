import { useEffect, useMemo, useState } from 'preact/hooks';
import { fetchPlaceDetails } from '../data/osm';
import { predictShopScore, type Prediction } from '../domain/predict';
import { formatHours, siteLabel, telHref, type PlaceDetails } from '../domain/place';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { shopSummary } from '../domain/edit';
import { mapPins, sortViews } from '../domain/logic';
import type { Shop, SandwichView } from '../domain/types';
import { CardList } from './CardList';
import { directionsTo, directionsUrl, photoUrl, scoreColor, scoreTextColor } from './format';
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

type Details = { state: 'loading' } | { state: 'done'; value: PlaceDetails | null } | { state: 'error' };

function usePlaceDetails(shop: Shop): Details {
  const [d, setD] = useState<Details>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    setD({ state: 'loading' });
    fetchPlaceDetails(shop).then((value) => live && setD({ state: 'done', value }), () => live && setD({ state: 'error' }));
    return () => { live = false; };
  }, [shop.name, shop.lat, shop.lng]);
  return d;
}

/** Your own sandwich photos from this shop, newest first, each with the sandwich it shows. */
function shopPhotos(views: SandwichView[]) {
  return views
    .flatMap((v) => v.visits.filter((x) => x.photo_id).map((x) => ({ photo: x.photo_id, date: x.date ?? '', order: x.source_order ?? 0, v })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order);
}

function Action({ href: to, icon, label, external, onClick, testid }: { href?: string; icon: string; label: string; external?: boolean; onClick?: () => void; testid?: string }) {
  const body = <><span class="action-icon" aria-hidden="true">{icon}</span><span class="action-label">{label}</span></>;
  return onClick
    ? <button type="button" class="action" onClick={onClick} data-testid={testid}>{body}</button>
    : <a class="action" href={to} data-testid={testid} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{body}</a>;
}

const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;

/** The score Claude would give this shop from Nolan's other entries, with the reasons behind it. */
function ClaudeRating({ p, tried }: { p: Prediction; tried: boolean }) {
  return (
    <details class="claude-rating" data-testid="claude-rating">
      <summary>
        <span class="claude-score" style={{ background: scoreColor(p.score), color: scoreTextColor(p.score) }}>{p.score.toFixed(1)}</span>
        <span><strong>Claude's rating</strong> <span class="muted">· {tried ? 'what your other entries predicted' : 'what you\'d likely give it'} · {p.confidence} confidence</span></span>
      </summary>
      <p class="muted small">Starts from your average across {p.basis} scored sandwiches{tried ? ' at other shops' : ''}, then adjusts for how you score places like this:</p>
      <ul class="reasons">
        {p.reasons.slice(0, 5).map((r) => (
          <li key={r.label}><span class={r.effect >= 0 ? 'up' : 'down'}>{sign(r.effect)}</span> {r.label} <span class="muted">({r.n} sandwich{r.n === 1 ? '' : 'es'})</span></li>
        ))}
        {!p.reasons.length && <li class="muted">Nothing here moves it far from your average.</li>}
      </ul>
    </details>
  );
}

/** Everything about one shop, laid out like a map listing: photos, score, quick actions, hours and contact, then every sandwich tried there. */
export function ShopPage({ shop, views, all, canEdit, onSaveShop, geocode }: {
  shop: Shop; views: SandwichView[]; all: SandwichView[]; canEdit: boolean;
  onSaveShop?: (s: ShopInput) => Promise<void>; geocode?: (q: string) => Promise<GeocodeResult>;
}) {
  const [editing, setEditing] = useState(false);
  const items = useMemo(() => sortViews(views, 'score'), [views]);
  const pins = useMemo(() => mapPins([shop], views), [shop, views]);
  const photos = useMemo(() => shopPhotos(views).slice(0, 5), [views]);
  const details = usePlaceDetails(shop);
  const guess = useMemo(() => predictShopScore(shop, all), [shop, all]);
  const place = details.state === 'done' ? details.value : null;
  const sum = shopSummary(views);
  const hours = formatHours(place?.hours ?? '');
  const address = shop.address || place?.address || '';
  const sub = [place?.kind, shop.chain === 'chain' ? 'Chain' : 'Local', shop.geography].filter(Boolean).join(' · ');
  const counts = [
    `${sum.sandwiches} sandwich${sum.sandwiches === 1 ? '' : 'es'} tried`,
    sum.visits > sum.sandwiches ? `${sum.visits} visits` : '',
  ].filter(Boolean).join(' · ');

  return (
    <section class="page shop-page" data-testid="shop-page">
      <a class="back" href={href({ name: 'home' })}>← All sandwiches</a>

      {photos.length > 0 && (
        <div class={`shop-photos shop-photos-${Math.min(photos.length, 3)}`} data-testid="shop-photos">
          {photos.slice(0, 3).map((p, i) => (
            <a key={p.photo} href={href({ name: 'sandwich', id: p.v.sandwich.sandwich_id })} class={i === 0 ? 'shop-photo-main' : 'shop-photo'}>
              <img src={photoUrl(p.photo, i === 0 ? 900 : 400)} alt={p.v.sandwich.name} />
              {i === 0 && <span class="shop-photo-caption">{p.v.sandwich.name}</span>}
              {i === 2 && photos.length > 3 && <span class="shop-photo-more">+{photos.length - 3}</span>}
            </a>
          ))}
        </div>
      )}

      <header class="shop-head">
        <h1>{shop.name}</h1>
        {sum.avg != null && (
          <p class="shop-rating" data-testid="shop-rating">
            <strong>{sum.avg.toFixed(1)}</strong>
            <span class="bar" aria-hidden="true"><span style={{ width: `${sum.avg * 10}%`, background: scoreColor(sum.avg) }} /></span>
            <span class="muted">your avg · {counts}{sum.best != null && sum.sandwiches > 1 ? ` · best ${sum.best}` : ''}</span>
          </p>
        )}
        <p class="muted">{sub}</p>
        {guess && <ClaudeRating p={guess} tried={sum.avg != null} />}
        {shop.status === 'wishlist' && <p><span class="tag">Want to try</span>{shop.wishlist_note ? ` ${shop.wishlist_note}` : ''}</p>}
      </header>

      <nav class="shop-actions-row" aria-label="Shop actions">
        <Action href={directionsTo(shop)} icon="➤" label="Directions" external testid="act-directions" />
        {place?.phone && <Action href={telHref(place.phone)} icon="☎" label="Call" testid="act-call" />}
        {place?.website && <Action href={place.website} icon="🌐" label="Website" external testid="act-website" />}
        <Action href={directionsUrl(shop)} icon="G" label="Google" external testid="act-google" />
        {canEdit && <Action href={href({ name: 'add', shopId: shop.shop_id })} icon="+" label="Log" testid="act-log" />}
        {canEdit && onSaveShop && geocode && <Action icon="✎" label="Edit" onClick={() => setEditing(true)} testid="act-edit" />}
      </nav>

      {editing && onSaveShop && geocode ? (
        <EditShop shop={shop} onSave={onSaveShop} geocode={geocode} onDone={() => setEditing(false)} />
      ) : (
        <ul class="shop-info" data-testid="shop-info">
          <li><span class="info-icon" aria-hidden="true">📍</span>
            <span>{address || 'Address not confirmed'}{!shop.location_confirmed && ' (location to confirm)'}</span></li>
          {hours.length > 0 && (
            <li><span class="info-icon" aria-hidden="true">🕒</span>
              <details class="shop-hours"><summary>Hours</summary>{hours.map((h) => <div key={h}>{h}</div>)}</details></li>
          )}
          {place?.phone && <li><span class="info-icon" aria-hidden="true">📞</span><a href={telHref(place.phone)}>{place.phone.split(';')[0]}</a></li>}
          {place?.website && <li><span class="info-icon" aria-hidden="true">🌐</span><a href={place.website} target="_blank" rel="noopener noreferrer">{siteLabel(place.website)}</a></li>}
          {details.state === 'loading' && <li class="muted small">Looking up hours and contact info…</li>}
          {details.state === 'done' && !place && <li class="muted small">No hours or contact info on OpenStreetMap for this shop. The Google button opens its listing.</li>}
          {details.state === 'error' && <li class="muted small">Couldn't load hours and contact info right now.</li>}
          {place && <li class="muted small"><span>Hours and contact info from <a href={`https://www.openstreetmap.org/${place.osm_id}`} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>.</span></li>}
        </ul>
      )}

      {pins.length > 0 && (
        <div class="shop-map"><MapView pins={pins} selectedShop={shop.shop_id} onSelect={() => {}} me={null} /></div>
      )}

      <h2>{items.length ? `What you've had · ${sum.sandwiches}` : 'Nothing tried here yet'}</h2>
      {items.length > 0 && <CardList groups={[{ label: '', items }]} me={null} selectedShop={null} />}
    </section>
  );
}
