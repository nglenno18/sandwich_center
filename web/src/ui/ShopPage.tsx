import { useEffect, useMemo, useState } from 'preact/hooks';
import { fetchPlaceDetails } from '../data/osm';
import { fetchShopPhotos } from '../data/api';
import { predictShopScore } from '../domain/predict';
import { GuessBadge } from './RatingInfo';
import { formatHours, siteLabel, telHref, type PlaceDetails } from '../domain/place';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { shopSummary } from '../domain/edit';
import { mapPins, sortViews } from '../domain/logic';
import type { LatLng, PlacePhoto, Shop, SandwichView } from '../domain/types';
import { CardList } from './CardList';
import { formatDate, awayFrom, directionsTo, directionsUrl, photoUrl, scoreColor } from './format';
import { MapView } from './MapView';
import { ScoreBadge } from './ScoreBadge';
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

/** The shop's storefront photos from Google: from the data if it has them, else asked for once. Null until known. */
function usePlacePhotos(shop: Shop): PlacePhoto[] | null {
  const [photos, setPhotos] = useState<PlacePhoto[] | null>(shop.place_photos ?? null);
  useEffect(() => {
    if (shop.place_photos) { setPhotos(shop.place_photos); return; }
    setPhotos(null);
    let live = true;
    fetchShopPhotos(shop.shop_id).then((p) => live && setPhotos(p), () => {});
    return () => { live = false; };
  }, [shop.shop_id, shop.place_photos]);
  return photos;
}

/** Your own sandwich photos from this shop, newest first, each with the sandwich it shows. */
function shopPhotos(views: SandwichView[]) {
  return views
    .flatMap((v) => {
      const byOld = [...v.visits].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.source_order ?? 0) - (b.source_order ?? 0));
      return v.visits.filter((x) => x.photo_id).map((x) => ({ photo: x.photo_id, date: x.date ?? '', order: x.source_order ?? 0, v, x, nth: byOld.indexOf(x) + 1, of: v.visits.length }));
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order);
}

type MyPhoto = ReturnType<typeof shopPhotos>[number];
const MOCK = (typeof localStorage !== 'undefined' && localStorage.getItem('mock-visit-photos')) || 'a';
const ORD = ['', '1st', '2nd', '3rd'];
const ordinal = (n: number) => ORD[n] ?? `${n}th`;
const shortDate = (d: string) => d ? formatDate(d) : '';
/** "Mar 14, 2025", "2nd visit · Aug 2, 2025", or for an undated one "2nd visit" / "Undated". */
function visitLabel(p: MyPhoto) {
  const when = shortDate(p.date);
  if (p.of > 1) return when ? `${when} · ${ordinal(p.nth)}` : `${ordinal(p.nth)} visit`;
  return when || 'Undated';
}
const visitHref = (p: MyPhoto) => `${href({ name: 'sandwich', id: p.v.sandwich.sandwich_id })}?visit=${encodeURIComponent(p.x.visit_id)}`;

function MyPhotos({ mine }: { mine: MyPhoto[] }) {
  if (MOCK === 'c') {
    const days: { date: string; items: MyPhoto[] }[] = [];
    for (const p of mine) {
      const last = days[days.length - 1];
      if (last && p.date && last.date === p.date) last.items.push(p); else days.push({ date: p.date, items: [p] });
    }
    return (
      <div class="my-photos my-photos-days" data-testid="my-photos" aria-label="Your sandwich photos">
        {days.map((d) => (
          <div class="photo-day" key={d.date + d.items[0].photo}>
            <div class="photo-day-head"><strong>{d.date ? shortDate(d.date) : 'Undated'}</strong>{d.items.length > 1 && <span> · {d.items.length} sandwiches</span>}</div>
            <div class="photo-day-row">
              {d.items.map((p) => (
                <a key={p.photo} href={visitHref(p)} class="my-photo">
                  <img src={photoUrl(p.photo, 300)} alt={p.v.sandwich.name} loading="lazy" />
                  <ScoreBadge score={p.x.overall} draft={p.x.score_status === 'draft'} />
                  <span>{p.v.sandwich.name}</span>
                  {p.of > 1 && <span class="my-photo-when">{ordinal(p.nth)} time</span>}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div class={`my-photos my-photos-${MOCK}`} data-testid="my-photos" aria-label="Your sandwich photos">
      {mine.map((p) => (
        <a key={p.photo} href={visitHref(p)} class="my-photo">
          <img src={photoUrl(p.photo, 300)} alt={p.v.sandwich.name} loading="lazy" />
          {MOCK === 'b' && <span class="photo-stamp">{p.date ? shortDate(p.date) : 'Undated'}</span>}
          {MOCK === 'b' && <ScoreBadge score={p.x.overall} draft={p.x.score_status === 'draft'} />}
          {MOCK === 'b' && p.of > 1 && <span class="photo-nth">{ordinal(p.nth)} visit</span>}
          <span>{p.v.sandwich.name}</span>
          {MOCK === 'a' && <span class="my-photo-when">{visitLabel(p)}</span>}
        </a>
      ))}
    </div>
  );
}

function Action({ href: to, icon, label, external, onClick, testid }: { href?: string; icon: string; label: string; external?: boolean; onClick?: () => void; testid?: string }) {
  const body = <><span class="action-icon" aria-hidden="true">{icon}</span><span class="action-label">{label}</span></>;
  return onClick
    ? <button type="button" class="action" onClick={onClick} data-testid={testid}>{body}</button>
    : <a class="action" href={to} data-testid={testid} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{body}</a>;
}

/** Everything about one shop, laid out like a map listing: photos, score, quick actions, hours and contact, then every sandwich tried there. */
export function ShopPage({ shop, views, all, canEdit, onSaveShop, geocode, me, ranks }: {
  shop: Shop; views: SandwichView[]; all: SandwichView[]; canEdit: boolean; me?: LatLng | null;
  /** Each scored sandwich's place in his overall ranking (1 = best), shown on its card. */
  ranks?: Map<string, number>;
  onSaveShop?: (s: ShopInput) => Promise<void>; geocode?: (q: string) => Promise<GeocodeResult>;
}) {
  const [editing, setEditing] = useState(false);
  // Best first by his own ranking (so ties in score follow the order he dragged them into); unranked ones after, by score.
  const items = useMemo(() => {
    const byScore = sortViews(views, 'score');
    if (!ranks?.size) return byScore;
    const at = (v: SandwichView) => ranks.get(v.sandwich.sandwich_id) ?? Infinity;
    return [...byScore].sort((a, b) => at(a) - at(b));
  }, [views, ranks]);
  const pins = useMemo(() => mapPins([shop], views), [shop, views]);
  const photos = useMemo(() => shopPhotos(views).slice(0, 5), [views]);
  const mine = useMemo(() => shopPhotos(views), [views]);
  const storefront = usePlacePhotos(shop) ?? [];
  const details = usePlaceDetails(shop);
  const guess = useMemo(() => predictShopScore(shop, all), [shop, all]);
  const place = details.state === 'done' ? details.value : null;
  const sum = shopSummary(views);
  const hours = formatHours(place?.hours ?? '');
  const address = shop.address || place?.address || '';
  const away = awayFrom(me, shop);
  const sub = [place?.kind, shop.chain === 'chain' ? 'Chain' : 'Local', shop.geography].filter(Boolean).join(' · ');
  const counts = [
    `${sum.sandwiches} sandwich${sum.sandwiches === 1 ? '' : 'es'} tried`,
    sum.visits > sum.sandwiches ? `${sum.visits} visits` : '',
  ].filter(Boolean).join(' · ');

  return (
    <section class="page shop-page" data-testid="shop-page">
      <a class="back" href={href({ name: 'home' })}>← All sandwiches</a>

      {storefront.length > 0 ? (
        <>
          <div class={`shop-photos shop-photos-${Math.min(storefront.length, 3)}`} data-testid="shop-photos">
            {storefront.slice(0, 3).map((p, i) => (
              <a key={p.id} href={photoUrl(p.id, 1600)} target="_blank" rel="noopener noreferrer" class={i === 0 ? 'shop-photo-main' : 'shop-photo'}>
                <img src={photoUrl(p.id, i === 0 ? 900 : 400)} alt={`${shop.name}${i === 0 ? '' : ` photo ${i + 1}`}`} />
              </a>
            ))}
          </div>
          <p class="photo-credit" data-testid="photo-credit">
            Photos from Google{storefront.some((p) => p.by) ? ' by ' : ''}
            {[...new Map(storefront.filter((p) => p.by).map((p) => [p.by, p])).values()].map((p, i) => (
              <span key={p.by}>{i > 0 && ', '}{p.by_uri ? <a href={p.by_uri} target="_blank" rel="noopener noreferrer">{p.by}</a> : p.by}</span>
            ))}
          </p>
          {mine.length > 0 && <MyPhotos mine={mine} />}
        </>
      ) : photos.length > 0 && (
        <div class={`shop-photos shop-photos-${Math.min(photos.length, 3)}`} data-testid="shop-photos">
          {photos.slice(0, 3).map((p, i) => (
            <a key={p.photo} href={visitHref(p)} class={i === 0 ? 'shop-photo-main' : 'shop-photo'}>
              <img src={photoUrl(p.photo, i === 0 ? 900 : 400)} alt={p.v.sandwich.name} />
              {MOCK === 'b'
                ? <><span class="photo-stamp">{p.date ? shortDate(p.date) : 'Undated'}</span>{i === 0 && <span class="shop-photo-caption">{p.v.sandwich.name}</span>}</>
                : <span class="shop-photo-caption">{i === 0 ? <>{p.v.sandwich.name} <em>· {visitLabel(p)}</em></> : (p.date ? shortDate(p.date) : visitLabel(p))}</span>}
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
        <p class="muted">{sub}{away && <> · <strong class="away" data-testid="shop-away">{away}</strong></>}</p>
        {guess && <div class="claude-rating" data-testid="claude-rating"><GuessBadge p={guess} name={shop.name} tried={sum.avg != null} label /></div>}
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
      {items.length > 0 && <CardList groups={[{ label: '', items }]} me={null} selectedShop={null} context={shop.name} ranks={ranks} />}
    </section>
  );
}
