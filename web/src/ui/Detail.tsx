import type { Auth } from '../data/auth';
import type { LatLng, SandwichView } from '../domain/types';
import { SignInToEdit } from './SignIn';
import { awayFrom, directionsUrl, formatDate, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';
import { ScoreTrend } from './ScoreTrend';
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

/** The way to the shop page, laid over the top photo (or standing alone when there's no photo). */
function ShopOnPhoto({ shop, others }: { shop: Shop; others: SandwichView[] }) {
  const note = others.length > 0 ? `+${others.length} more tried here` : 'Hours, photos & directions';
  return (
    <a class="shop-on-photo" href={href({ name: 'shop', id: shop.shop_id })} data-testid="also-tried"
      aria-label={`${shop.name} shop page: ${others.length > 0 ? `also tried here: ${others.map((o) => o.sandwich.name).join(', ')}` : note}`}>
      <span class="sop-text"><strong>{shop.name.length > 16 ? 'See store page' : `See ${shop.name}`}</strong><span>{note}</span></span>
      <span class="sop-arrow" aria-hidden="true">→</span>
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
      <div class="detail-shop-top">
        <h1>{s.homemade || !v.shop ? 'Homemade' : <a class="shop-link" href={href({ name: 'shop', id: v.shop.shop_id })} data-testid="shop-link">{v.shop.name}</a>}</h1>
        <p class="muted">
          {[v.shop?.geography, v.shop ? (v.shop.chain === 'chain' ? 'Chain' : 'Local') : ''].filter(Boolean).join(' · ')}
        </p>
      </div>
      {(photos.length > 0 || (v.shop && !s.homemade)) && (
        <div class={`detail-hero${photos.length ? '' : ' detail-hero-empty'}`}>
          {photos.length > 0 && (
            <div class="detail-photos">
              {photos.map((p) => <img key={p.photo_id} src={photoUrl(p.photo_id, 1200)} alt={`${s.name}, ${formatDate(p.date)}`} />)}
            </div>
          )}
          {v.shop && !s.homemade && <ShopOnPhoto shop={v.shop} others={others} />}
        </div>
      )}
      <header class="detail-head detail-head-below">
        <div>
          <p class="detail-sandwich">{s.name}</p>
          {s.description && <p class="detail-ingredients" data-testid="ingredients">{s.description}</p>}
        </div>
        <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} size="lg" />
      </header>
      {canEdit && v.visits.length > 0 && (
        <p class="detail-edit"><a class="button button-secondary" href={href({ name: 'editSandwich', id: s.sandwich_id })}>Edit sandwich or add a photo</a></p>
      )}
      {!canEdit && auth && <SignInToEdit auth={auth} />}
      {v.latest?.score_status === 'draft' && <p class="note">Draft score, read from the notes. {canEdit ? 'Edit the visit to confirm it.' : ''}</p>}

      <dl class="tag-grid">
        {tags.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val || '—'}</dd></div>)}
      </dl>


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
