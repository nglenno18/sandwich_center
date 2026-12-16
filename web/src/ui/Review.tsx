import { useState } from 'preact/hooks';
import type { SandwichView, Shop } from '../domain/types';
import { directionsUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';

/** Owner-only queue: draft scores and guessed shop locations to confirm (R7, R11). */
export function Review({ views, shops, confirmVisit, confirmShop }: {
  views: SandwichView[]; shops: Shop[];
  confirmVisit: (sandwichId: string, visitId: string) => Promise<void>;
  confirmShop: (shopId: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const drafts = views.flatMap((v) => v.visits.filter((x) => x.score_status === 'draft').map((x) => ({ v, x })));
  const unsure = shops.filter((s) => !s.location_confirmed || s.lat == null);
  return (
    <section class="page">
      <h1>Review</h1>
      {error && <p class="error" role="alert">{error}</p>}
      <h2>Draft scores ({drafts.length})</h2>
      {drafts.length === 0 && <p class="muted">All scores confirmed.</p>}
      <ul class="review-list">
        {drafts.map(({ v, x }) => (
          <li key={x.visit_id} data-testid="draft">
            <ScoreBadge score={x.overall} draft />
            <div class="grow"><strong>{v.shop?.name ?? 'Homemade'}</strong>
              <div><a href={href({ name: 'sandwich', id: v.sandwich.sandwich_id })}>{v.sandwich.name}</a></div></div>
            <a href={href({ name: 'edit', visitId: x.visit_id })}>Edit</a>
            <button type="button" class="button" disabled={busy === x.visit_id || x.overall == null}
              onClick={() => run(x.visit_id, () => confirmVisit(v.sandwich.sandwich_id, x.visit_id))}>Confirm</button>
          </li>
        ))}
      </ul>
      <h2>Locations to check ({unsure.length})</h2>
      <ul class="review-list">
        {unsure.map((s) => (
          <li key={s.shop_id} data-testid="unsure-shop">
            <div class="grow"><strong>{s.name}</strong>
              <div class="muted">{s.address || 'No address'}{s.lat == null ? ' · not on the map' : ''}</div></div>
            <a href={directionsUrl(s)} target="_blank" rel="noopener noreferrer">Map</a>
            <button type="button" class="button" disabled={busy === s.shop_id || s.lat == null}
              onClick={() => run(s.shop_id, () => confirmShop(s.shop_id))}>Correct</button>
          </li>
        ))}
      </ul>
      <p class="muted">To fix a wrong address, edit the Shops tab in the Sheet (address, lat, lng). It shows here on the next load.</p>
    </section>
  );
}
