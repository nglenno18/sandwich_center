import { useMemo, useState } from 'preact/hooks';
import { planPhotoFix } from '../domain/photoFix';
import type { Dataset, SandwichView, Shop } from '../domain/types';
import { directionsUrl, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';

/** Owner-only queue: draft scores and guessed shop locations to confirm (R7, R11). */
function Thumb({ id }: { id: string }) {
  return id ? <img class="fix-thumb" src={photoUrl(id, 200)} alt="" loading="lazy" /> : <span class="fix-thumb fix-thumb-none">No photo</span>;
}

/** One-time repair: photos the import put on the sandwich above the right one in the doc. */
function PhotoFix({ data, views, setPhoto, onDone }: {
  data: Dataset; views: SandwichView[]; setPhoto: (sandwichId: string, visitId: string, photoId: string) => Promise<void>; onDone: () => void;
}) {
  const plan = useMemo(() => planPhotoFix(data), [data]);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  if (!plan.rows.length) return null;
  const name = (sid: string) => {
    const v = views.find((x) => x.sandwich.sandwich_id === sid);
    return v ? `${v.sandwich.homemade ? 'Homemade' : v.shop?.name ?? ''} · ${v.sandwich.name}` : sid;
  };
  const apply = async () => {
    setRunning(true);
    setError('');
    try {
      // Every new value was read before the first save, so the order doesn't matter.
      for (const [i, r] of plan.rows.entries()) {
        if (i < done) continue;
        await setPhoto(r.sandwichId, r.visit.visit_id, r.next);
        setDone(i + 1);
      }
      onDone();
    } catch (e) {
      setError(`${(e as Error).message}. Tap Fix again to carry on from where it stopped.`);
    } finally {
      setRunning(false);
    }
  };
  return (
    <section class="photo-fix" data-testid="photo-fix">
      <h2>Photos on the wrong sandwich ({plan.rows.length})</h2>
      <p>
        In the older part of your log doc, each photo sits just above the next sandwich's name, and the import gave it to
        the sandwich above instead. This moves each photo down to the sandwich it belongs to.
      </p>
      <button type="button" class="button" disabled={running} onClick={apply} data-testid="photo-fix-apply">
        {running ? `Fixing… ${done} of ${plan.rows.length}` : done ? 'Fix the rest' : `Fix ${plan.rows.length} photos`}
      </button>
      {error && <p class="error" role="alert">{error}</p>}
      <details class="small">
        <summary>See every change</summary>
        <ul class="fix-list">
          {plan.rows.map((r, i) => (
            <li key={r.visit.visit_id} class={i < done ? 'fix-done' : ''}>
              <Thumb id={r.current} /><span aria-hidden="true">→</span><Thumb id={r.next} />
              <a href={href({ name: 'sandwich', id: r.sandwichId })}>{name(r.sandwichId)}</a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function Review({ data, views, shops, confirmVisit, confirmShop, setPhoto, reload }: {
  data: Dataset; views: SandwichView[]; shops: Shop[];
  confirmVisit: (sandwichId: string, visitId: string) => Promise<void>;
  confirmShop: (shopId: string) => Promise<void>;
  setPhoto: (sandwichId: string, visitId: string, photoId: string) => Promise<void>;
  reload: () => void;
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
      <PhotoFix data={data} views={views} setPhoto={setPhoto} onDone={reload} />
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
