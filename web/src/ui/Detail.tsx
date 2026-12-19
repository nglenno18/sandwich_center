import { useEffect, useRef, useState } from 'preact/hooks';
import { groupRepeats } from '../domain/repeats';
import { averageScore } from '../domain/logic';
import { rankWorthShowing } from '../domain/rank';
import { whileSaving } from '../data/saveLock';
import { VisitTimeline } from './VisitTimeline';
import { todayLocal } from './VisitForm';
import type { Auth } from '../data/auth';
import type { LatLng, SandwichView } from '../domain/types';
import { SignInToEdit } from './SignIn';
import { readNavContext, stepsFor } from '../data/navContext';
import type { Visit } from '../domain/types';
import { awayFrom, formatDate, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';
import { toLines } from './fields';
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

/** One visit: date, price and score, sub-scores, then the changes asked for (as chips) and notes. */
function VisitItem({ group, n, canEdit, onHadAgain, focus }: {
  /** One visit, or a run of repeats of the same experience (newest first) shown as one card. */
  group: Visit[]; n: string; canEdit: boolean; onHadAgain?: (v: Visit, date: string) => Promise<void>;
  /** The visit a shop-page photo was tapped for: if it's in this card, the card is scrolled to and highlighted. */
  focus?: string;
}) {
  const x = group[0];
  const focused = !!focus && group.some((g) => g.visit_id === focus);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'center' }); }, [focused]);
  const [saving, setSaving] = useState(false);
  /** "+1" opens a date (today to start); Save logs the repeat on that date. */
  const [againDate, setAgainDate] = useState<string | null>(null);
  const again = async (e: Event) => {
    e.preventDefault();
    if (!onHadAgain || !againDate) return;
    setSaving(true);
    try { await whileSaving(() => onHadAgain(x, againDate)); setAgainDate(null); } catch { /* cancelled or failed: keep the date open to try again */ } finally { setSaving(false); }
  };
  const mods = toLines(x.mods);
  const notes = toLines(x.notes);
  const hasSubs = x.bread_score != null || x.fillings_score != null || x.value_score != null;
  return (
    <li ref={ref} class={`visit${focused ? ' visit-focus' : ''}`} data-testid="visit" data-focused={focused || undefined}>
      <div class="visit-head">
        <div class="visit-when">
          <strong>{n}{formatDate(x.date)}</strong>
          {x.price != null && <span class="visit-price" data-testid="visit-price">Paid ${x.price.toFixed(2)}</span>}
          {group.length > 1 && <span class="visit-times" data-testid="visit-times">Had it {group.length} times</span>}
        </div>
        <ScoreBadge score={x.overall} draft={x.score_status === 'draft'} />
      </div>
      {hasSubs && (
        <div class="visit-subs">
          <SubScore label="Bread" value={x.bread_score} />
          <SubScore label="Fillings" value={x.fillings_score} />
          <SubScore label="Value" value={x.value_score} />
        </div>
      )}
      {mods.length > 0 && (
        <div class="visit-block" data-testid="visit-changes">
          <h3 class="visit-label">Changes</h3>
          <ul class="mod-chips">{mods.map((m, i) => <li class="mod-chip" key={i}><span aria-hidden="true">✎</span>{m}</li>)}</ul>
        </div>
      )}
      {notes.length > 0 && (
        <div class="visit-block" data-testid="visit-notes">
          <h3 class="visit-label">Notes</h3>
          <ul class="visit-notes">{notes.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>
      )}
      {group.length > 1 && (
        <details class="repeat-dates" data-testid="repeat-dates">
          <summary>All {group.length} dates</summary>
          <ul>
            {group.map((g) => (
              <li key={g.visit_id}>
                {canEdit ? <a href={href({ name: 'edit', visitId: g.visit_id })} title="Edit this visit">{g.date ? formatDate(g.date) : 'Undated'}</a>
                  : <span>{g.date ? formatDate(g.date) : 'Undated'}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {canEdit && (<>
        {againDate != null && onHadAgain && (
          <form class="again-form" onSubmit={again} data-testid="again-form">
            <label>
              <span>Had it again, the same way, on</span>
              <input type="date" value={againDate} required aria-label="Date had again" autoFocus
                onInput={(e) => setAgainDate((e.target as HTMLInputElement).value)} />
            </label>
            <span class="again-actions">
              <button type="button" class="link" onClick={() => setAgainDate(null)}>Cancel</button>
              <button type="submit" class="button button-sm" disabled={saving || !againDate} data-testid="again-save">{saving ? 'Saving…' : 'Save'}</button>
            </span>
          </form>
        )}
        <div class="visit-foot">
          {onHadAgain && againDate == null && (
            <button type="button" class="pill-link pill-again" onClick={() => setAgainDate(todayLocal())} data-testid="had-again"
              title="Had it again, the same way: pick the date">+1</button>
          )}
          <a class="pill-link" href={href({ name: 'add', copyFrom: x.visit_id })} data-testid="copy-visit"
            title="Start a new visit with these scores, changes and notes"><span aria-hidden="true">⧉</span> Copy</a>
          <a class="pill-link" href={href({ name: 'edit', visitId: x.visit_id })}><span aria-hidden="true">✎</span> Edit visit</a>
        </div>
      </>)}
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

const avgTitle = (n: number) => `Your ranking uses your latest visit's score. This is the average of all ${n} scored visits.`;

export function Detail({ v, all, canEdit, auth, me, ranks, onHadAgain, focusVisit }: {
  v: SandwichView; all: SandwichView[]; canEdit: boolean; auth?: Auth; me?: LatLng | null;
  /** Open scrolled to this visit (a photo on the shop page was tapped). */
  focusVisit?: string;
  /** "+1" on a visit: had it again on a picked date, the same way (saved as a new dated visit). */
  onHadAgain?: (v: Visit, date: string) => Promise<void>;
  /** Each scored sandwich's place in his overall ranking (1 = best). */
  ranks?: Map<string, number>;
}) {
  const s = v.sandwich;
  const avg = averageScore(v.visits);
  const placed = ranks?.get(s.sandwich_id);
  /** His place in the ranking, only when it's near the top. */
  const rank = placed != null && rankWorthShowing(placed, ranks!.size) ? placed : null;
  const photos = v.visits.filter((x) => x.photo_id);
  const compares = s.compare_to.map((id) => all.find((x) => x.sandwich.sandwich_id === id)).filter(Boolean) as SandwichView[];
  const tags = ([['Bread', s.bread], ['Meat', s.meat], ['Shape', s.shape], ['Prep', s.prep]] as [string, string][]).filter(([, val]) => val);
  const others = v.shop ? all.filter((x) => x.shop?.shop_id === v.shop!.shop_id && x !== v) : [];
  const newest = [...v.visits].reverse();
  const groups = groupRepeats(newest);
  /** "Visit 3 · ": the newest visit of a card, counted from the first. */
  const label = (g: Visit[]) => {
    if (v.visits.length <= 1) return '';
    const to = v.visits.indexOf(g[0]) + 1;
    return g.length > 1 ? `Visits ${to - g.length + 1}–${to} · ` : `Visit ${to} · `;
  };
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
          {(tags.length > 0 || (s.custom && !s.homemade)) && (
            <div class="tags detail-tags" data-testid="sandwich-tags">
              {s.custom && !s.homemade && <span class="tag tag-custom" title="A build-your-own, not a menu item" data-testid="custom-tag">Built my own</span>}
              {tags.map(([k, val]) => <span class="tag" key={k} title={k}>{val}</span>)}
            </div>
          )}
        </div>
        <div class={`detail-score${rank != null ? ' detail-score-ranked' : ''}`}>
          <div class="detail-score-row">
            {rank != null && (
              <span class="detail-side detail-rank" data-testid="detail-rank" title={`#${rank} of ${ranks!.size} in your ranking`}>
                <strong>#{rank}</strong><small>of {ranks!.size}</small>
              </span>
            )}
            <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} size="lg" />
          </div>
          {avg && (rank != null ? (
            <span class="detail-avg-line" data-testid="score-average" title={avgTitle(avg.n)}>
              Avg <strong>{avg.avg}</strong> · {avg.n} visits
            </span>
          ) : (
            <span class="detail-side detail-avg" data-testid="score-average" title={avgTitle(avg.n)}>
              <strong>{avg.avg}</strong><small>avg of {avg.n}</small>
            </span>
          ))}
        </div>
      </header>
      {newest.length > 0 && (
        <section class="latest-visit" data-testid="latest-visit">
          <h2>{v.visits.length === 1 ? 'Visit' : 'Latest visit'}</h2>
          <ol class="visits"><VisitItem group={groups[0]} n={label(groups[0])} canEdit={canEdit} onHadAgain={onHadAgain} focus={focusVisit} /></ol>
          {canEdit && <a class="button" href={href({ name: 'add', sandwichId: s.sandwich_id, shopId: s.shop_id || undefined })}>Log another visit</a>}
        </section>
      )}
      {!canEdit && auth && <SignInToEdit auth={auth} />}



      {groups.length > 1 && (
        <section>
          <h2>Earlier visits</h2>
          <ol class="visits">
            {groups.slice(1).map((g) => <VisitItem key={g[0].visit_id} group={g} n={label(g)} canEdit={canEdit} onHadAgain={onHadAgain} focus={focusVisit} />)}
          </ol>
        </section>
      )}

      {/* The cards above already show each visit unless some fold repeats together ("Had it 3 times"); only then list every date. */}
      {groups.length < v.visits.length && <VisitTimeline visits={v.visits} canEdit={canEdit} />}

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
