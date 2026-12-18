import type { Auth } from '../data/auth';
import type { LatLng, SandwichView } from '../domain/types';
import { SignInToEdit } from './SignIn';
import { readNavContext, saveNavContext, stepsFor } from '../data/navContext';
import { rankWindow } from '../domain/rank';
import type { Visit } from '../domain/types';
import { awayFrom, formatDate, photoUrl } from './format';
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

/** A storefront icon on the top right of the photo: "Enter shop" goes to the shop page. */
function ShopOnPhoto({ shop, others }: { shop: Shop; others: SandwichView[] }) {
  return (
    <a class="shop-on-photo" href={href({ name: 'shop', id: shop.shop_id })} data-testid="also-tried"
      aria-label={`Enter ${shop.name}: shop page${others.length > 0 ? `, also tried here: ${others.map((o) => o.sandwich.name).join(', ')}` : ''}`}>
      <svg class="sop-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
        <path d="M3 9.5 4.6 4h14.8L21 9.5" />
        <path d="M3 9.5c0 1.4 1 2.5 2.25 2.5S7.5 10.9 7.5 9.5c0 1.4 1 2.5 2.25 2.5S12 10.9 12 9.5c0 1.4 1 2.5 2.25 2.5s2.25-1.1 2.25-2.5c0 1.4 1 2.5 2.25 2.5S21 10.9 21 9.5" />
        <path d="M4.5 12v8h15v-8" />
        <path d="M10 20v-5h4v5" />
      </svg>
      <span class="sop-label">Enter shop</span>
      {others.length > 0 && <span class="sop-more" aria-hidden="true">+{others.length}</span>}
    </a>
  );
}

/** One visit: date and score, sub-scores, price, changes and notes. */
function VisitItem({ x, n, canEdit }: { x: Visit; n: string; canEdit: boolean }) {
  return (
    <li class="visit" data-testid="visit">
      <div class="visit-head">
        <strong>{n}{formatDate(x.date)}</strong>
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
  );
}

/** "← Your ranking   ‹ 3 of 12 ›": back to the list he came from, and the sandwiches before and after this one in it. */
function ListSteps({ id }: { id: string }) {
  const ctx = readNavContext();
  const step = stepsFor(ctx, id);
  if (!ctx || !step) return <a class="back" href={href({ name: 'home' })}>← All sandwiches</a>;
  return (
    <nav class="list-steps" aria-label={`${ctx.label}: sandwich ${step.at} of ${step.total}`} data-testid="list-steps">
      <a class="back" href={ctx.back}>← {ctx.label}</a>
      <span class="steps">
        {step.prev ? <a class="step" href={href({ name: 'sandwich', id: step.prev })} aria-label="Previous sandwich" data-testid="step-prev">‹</a>
          : <span class="step step-off" aria-hidden="true">‹</span>}
        <span class="step-count">{step.at} of {step.total}</span>
        {step.next ? <a class="step" href={href({ name: 'sandwich', id: step.next })} aria-label="Next sandwich" data-testid="step-next">›</a>
          : <span class="step step-off" aria-hidden="true">›</span>}
      </span>
    </nav>
  );
}

/**
 * "Your ranking": where this sandwich sits among all of his, with the two ranked just above and below it.
 * Opening one remembers the full ranking, so the ‹ › arrows step through it.
 */
function RankingSection({ id, ranks, all }: { id: string; ranks: Map<string, number>; all: SandwichView[] }) {
  const ids = rankWindow(ranks, id);
  if (!ids.length) return null;
  const byId = new Map(all.map((x) => [x.sandwich.sandwich_id, x]));
  const remember = () => saveNavContext({
    label: 'Your ranking', back: '#/', ids: [...ranks.entries()].sort((a, b) => a[1] - b[1]).map(([x]) => x),
  });
  return (
    <section class="detail-ranking" data-testid="detail-ranking">
      <h2>Your ranking <span class="muted">#{ranks.get(id)} of {ranks.size}</span></h2>
      <ol class="shop-card-list">
        {ids.map((rid) => {
          const r = byId.get(rid);
          if (!r) return null;
          const here = rid === id;
          const photo = [...r.visits].reverse().find((x) => x.photo_id)?.photo_id ?? '';
          const body = (
            <>
              <span class="shop-item-rank">#{ranks.get(rid)}</span>
              <span class="shop-item-photo">
                {photo ? <img src={photoUrl(photo, 160)} alt="" loading="lazy" /> : <span aria-hidden="true">🥪</span>}
              </span>
              <span class="shop-item-body">
                <span class="shop-item-name">{r.sandwich.name}</span>
                <span class="shop-item-meta">{r.sandwich.homemade || !r.shop ? 'Homemade' : r.shop.name}</span>
              </span>
              <ScoreBadge score={r.score} draft={r.latest?.score_status === 'draft'} />
            </>
          );
          return (
            <li key={rid}>
              {here
                ? <div class="shop-item rank-here" aria-current="true" data-testid="ranking-here">{body}</div>
                : <a class="shop-item" href={href({ name: 'sandwich', id: rid })} onClick={remember} data-testid="ranking-item">{body}</a>}
            </li>
          );
        })}
      </ol>
      <a class="link" href="#/" onClick={remember} data-testid="ranking-all">See your full ranking →</a>
    </section>
  );
}

export function Detail({ v, all, canEdit, auth, me, ranks }: {
  v: SandwichView; all: SandwichView[]; canEdit: boolean; auth?: Auth; me?: LatLng | null;
  /** Each scored sandwich's place in his overall ranking (1 = best). */
  ranks?: Map<string, number>;
}) {
  const s = v.sandwich;
  const photos = v.visits.filter((x) => x.photo_id);
  const compares = s.compare_to.map((id) => all.find((x) => x.sandwich.sandwich_id === id)).filter(Boolean) as SandwichView[];
  const tags = ([['Bread', s.bread], ['Meat', s.meat], ['Shape', s.shape], ['Prep', s.prep]] as [string, string][]).filter(([, val]) => val);
  const others = v.shop ? all.filter((x) => x.shop?.shop_id === v.shop!.shop_id && x !== v) : [];
  const newest = [...v.visits].reverse();
  return (
    <article class="detail">
      <ListSteps id={s.sandwich_id} />
      <div class="detail-shop-top">
        <h1>{s.homemade || !v.shop ? 'Homemade' : <a class="shop-link" href={href({ name: 'shop', id: v.shop.shop_id })} data-testid="shop-link">{v.shop.name}</a>}</h1>
        <p class="muted">
          {[v.shop?.geography, v.shop ? (v.shop.chain === 'chain' ? 'Chain' : 'Local') : ''].filter(Boolean).join(' · ')}
          {v.shop && awayFrom(me, v.shop) && <> · <strong class="away" data-testid="sandwich-away">{awayFrom(me, v.shop)}</strong></>}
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
          <p class="detail-sandwich">{s.name}
            {canEdit && v.visits.length > 0 && (
              <a class="edit-icon" href={href({ name: 'editSandwich', id: s.sandwich_id })} aria-label="Edit sandwich or add a photo"
                title="Edit sandwich or add a photo" data-testid="edit-sandwich">✎</a>
            )}
          </p>
          {s.description && <p class="detail-ingredients" data-testid="ingredients">{s.description}</p>}
          {tags.length > 0 && (
            <div class="tags detail-tags" data-testid="sandwich-tags">
              {tags.map(([k, val]) => <span class="tag" key={k} title={k}>{val}</span>)}
            </div>
          )}
        </div>
        <div class="detail-score">
          <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} size="lg" />
          {ranks?.has(s.sandwich_id) && (
            <span class="shop-item-rank" data-testid="detail-rank" title={`#${ranks.get(s.sandwich_id)} of ${ranks.size} in your ranking`}>
              #{ranks.get(s.sandwich_id)}<small>of {ranks.size}</small>
            </span>
          )}
        </div>
      </header>
      {newest.length > 0 && (
        <section class="latest-visit" data-testid="latest-visit">
          <h2>{v.visits.length === 1 ? 'Visit' : 'Latest visit'}</h2>
          <ol class="visits"><VisitItem x={newest[0]} n={v.visits.length > 1 ? `Visit ${v.visits.length} · ` : ''} canEdit={canEdit} /></ol>
          {canEdit && <a class="button" href={href({ name: 'add', sandwichId: s.sandwich_id, shopId: s.shop_id || undefined })}>Log another visit</a>}
        </section>
      )}
      {!canEdit && auth && <SignInToEdit auth={auth} />}

      {ranks && <RankingSection id={s.sandwich_id} ranks={ranks} all={all} />}


      {v.visits.filter((x) => x.overall != null).length > 1 && <ScoreTrend visits={v.visits} />}

      {newest.length > 1 && (
        <section>
          <h2>Earlier visits</h2>
          <ol class="visits">
            {newest.slice(1).map((x, i) => <VisitItem key={x.visit_id} x={x} n={`Visit ${v.visits.length - 1 - i} · `} canEdit={canEdit} />)}
          </ol>
        </section>
      )}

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
