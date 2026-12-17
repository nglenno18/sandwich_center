import type { Auth } from '../data/auth';
import type { LatLng, SandwichView } from '../domain/types';
import { SignInToEdit } from './SignIn';
import { awayFrom, directionsUrl, formatDate, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';
import { ScoreTrend } from './ScoreTrend';
import { shopSummary } from '../domain/edit';
import type { Shop } from '../domain/types';

function SubScore({ label, value }: { label: string; value: number | null }) {
  if (value == null) return null;
  return (
    <div class="subscore">
      <span>{label}</span>
      <span class="bar" aria-hidden="true"><span style={{ width: `${(value / 5) * 100}%` }} /></span>
      <span>{value}/5</span>
    </div>
  );
}

/** A tappable preview of the shop, near the top, so the shop page is one obvious tap away. */
function ShopTeaser({ shop, here, others, me }: { shop: Shop; here: SandwichView; others: SandwichView[]; me?: LatLng | null }) {
  const sum = shopSummary([here, ...others]);
  const photo = shop.place_photos?.[0]?.id
    ?? others.flatMap((o) => o.visits.map((x) => x.photo_id)).find(Boolean)
    ?? here.visits.map((x) => x.photo_id).find(Boolean) ?? '';
  const away = awayFrom(me, shop);
  const line = [
    sum.avg != null ? `Your avg ${sum.avg.toFixed(1)}` : '',
    `${sum.sandwiches} sandwich${sum.sandwiches === 1 ? '' : 'es'} tried`,
    away,
  ].filter(Boolean).join(' · ');
  return (
    <a class="shop-teaser" href={href({ name: 'shop', id: shop.shop_id })} data-testid="also-tried">
      <span class="shop-teaser-photo">{photo ? <img src={photoUrl(photo, 300)} alt="" loading="lazy" /> : <span aria-hidden="true">🏪</span>}</span>
      <span class="shop-teaser-body">
        <strong>{shop.name}</strong>
        <span class="muted">{line}</span>
        {others.length > 0 && (
          <span class="shop-teaser-others">
            Also tried here: {others.slice(0, 3).map((o) => o.sandwich.name).join(', ')}{others.length > 3 ? ` +${others.length - 3}` : ''}
          </span>
        )}
        <span class="shop-teaser-cta">{others.length > 0 ? `See all ${others.length + 1} sandwiches, hours & photos` : 'See the shop: hours, photos & directions'} →</span>
      </span>
    </a>
  );
}

export function Detail({ v, all, canEdit, auth, me }: { v: SandwichView; all: SandwichView[]; canEdit: boolean; auth?: Auth; me?: LatLng | null }) {
  const s = v.sandwich;
  const photos = v.visits.filter((x) => x.photo_id);
  const compares = s.compare_to.map((id) => all.find((x) => x.sandwich.sandwich_id === id)).filter(Boolean) as SandwichView[];
  const tags: [string, string][] = [['Bread', s.bread], ['Meat', s.meat], ['Shape', s.shape], ['Prep', s.prep]];
  const others = v.shop ? all.filter((x) => x.shop?.shop_id === v.shop!.shop_id && x !== v) : [];
  return (
    <article class="detail">
      <a class="back" href={href({ name: 'home' })}>← All sandwiches</a>
      {photos.length > 0 && (
        <div class="detail-photos">
          {photos.map((p) => <img key={p.photo_id} src={photoUrl(p.photo_id, 1200)} alt={`${s.name}, ${formatDate(p.date)}`} />)}
        </div>
      )}
      <header class="detail-head">
        <div>
          <h1>{s.homemade || !v.shop ? 'Homemade' : <a class="shop-link" href={href({ name: 'shop', id: v.shop.shop_id })} data-testid="shop-link">{v.shop.name}</a>}</h1>
          <p class="detail-sandwich">{s.name}</p>
          <p class="muted">
            {[v.shop?.geography, v.shop ? (v.shop.chain === 'chain' ? 'Chain' : 'Local') : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} size="lg" />
      </header>
      {canEdit && v.visits.length > 0 && (
        <p class="detail-edit"><a class="button button-secondary" href={href({ name: 'editSandwich', id: s.sandwich_id })}>Edit sandwich or add a photo</a></p>
      )}
      {!canEdit && auth && <SignInToEdit auth={auth} />}
      {v.shop && !s.homemade && <ShopTeaser shop={v.shop} here={v} others={others} me={me} />}
      {v.latest?.score_status === 'draft' && <p class="note">Draft score, read from the notes. {canEdit ? 'Edit the visit to confirm it.' : ''}</p>}

      <dl class="tag-grid">
        {tags.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val || '—'}</dd></div>)}
      </dl>

      {s.description && <section><h2>On the menu</h2><p>{s.description}</p></section>}

      {v.shop && (
        <section>
          <h2>Where</h2>
          <p>{v.shop.address || 'Address not confirmed'}{!v.shop.location_confirmed && ' (location to confirm)'}
            {awayFrom(me, v.shop) && <> · <strong class="away" data-testid="sandwich-away">{awayFrom(me, v.shop)}</strong></>}</p>
          <p><a href={directionsUrl(v.shop)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a></p>
        </section>
      )}

      {v.visits.filter((x) => x.overall != null).length > 1 && <ScoreTrend visits={v.visits} />}

      <section>
        <h2>{v.visits.length > 1 ? `${v.visits.length} visits` : 'Visit'}</h2>
        <ol class="visits">
          {[...v.visits].reverse().map((x, i) => (
            <li key={x.visit_id} class="visit" data-testid="visit">
              <div class="visit-head">
                <strong>{v.visits.length > 1 ? `Visit ${v.visits.length - i} · ` : ''}{formatDate(x.date)}</strong>
                <ScoreBadge score={x.overall} draft={x.score_status === 'draft'} />
              </div>
              <SubScore label="Bread" value={x.bread_score} />
              <SubScore label="Fillings" value={x.fillings_score} />
              <SubScore label="Value" value={x.value_score} />
              {x.price != null && <p>Paid ${x.price.toFixed(2)}</p>}
              {x.mods && <><h3>Changes</h3><ul>{x.mods.split('\n').map((m) => <li key={m}>{m}</li>)}</ul></>}
              {x.notes && <><h3>Notes</h3><ul>{x.notes.split('\n').map((m) => <li key={m}>{m}</li>)}</ul></>}
              {canEdit && <a class="link" href={href({ name: 'edit', visitId: x.visit_id })}>Edit visit</a>}
            </li>
          ))}
        </ol>
        {canEdit && <a class="button" href={href({ name: 'add', sandwichId: s.sandwich_id, shopId: s.shop_id || undefined })}>Log another visit</a>}
      </section>

      {(compares.length > 0 || s.compare_text) && (
        <section>
          <h2>Compared to</h2>
          <ul>
            {compares.map((c) => (
              <li key={c.sandwich.sandwich_id}><a href={href({ name: 'sandwich', id: c.sandwich.sandwich_id })}>{c.shop?.name ?? 'Homemade'} · {c.sandwich.name}</a></li>
            ))}
            {s.compare_text && <li>{s.compare_text}</li>}
          </ul>
        </section>
      )}
    </article>
  );
}
