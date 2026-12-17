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
function PhotoFix({ data, views, setPhoto, uploadPhoto, onDone }: {
  data: Dataset; views: SandwichView[];
  setPhoto: (sandwichId: string, visitId: string, photoId: string) => Promise<void>;
  uploadPhoto: (photo: Blob) => Promise<string>;
  onDone: () => void;
}) {
  const rows = useMemo(() => planPhotoFix(data), [data]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  if (!rows.length) return null;
  const left = rows.filter((r) => !done.has(r.visit.visit_id));
  const name = (sid: string) => {
    const v = views.find((x) => x.sandwich.sandwich_id === sid);
    return v ? `${v.sandwich.homemade ? 'Homemade' : v.shop?.name ?? ''} · ${v.sandwich.name}` : sid;
  };
  const apply = async () => {
    setRunning(true);
    setError('');
    try {
      // Each visit's photo is fixed in advance, so the order doesn't matter and a stop loses nothing.
      for (const r of left) {
        let photoId = r.next;
        if (r.asset) {
          const res = await fetch(r.asset);
          if (!res.ok) throw new Error(`Could not load the photo for ${name(r.sandwichId)}`);
          photoId = await uploadPhoto(await res.blob());
        }
        await setPhoto(r.sandwichId, r.visit.visit_id, photoId);
        setDone((d) => new Set(d).add(r.visit.visit_id));
      }
      onDone();
    } catch (e) {
      setError(`${(e as Error).message}. Tap Fix again to finish the rest.`);
    } finally {
      setRunning(false);
    }
  };
  const fixed = rows.length - left.length;
  return (
    <section class="photo-fix" data-testid="photo-fix">
      <h2>Photos still to fix ({left.length})</h2>
      <p>
        The last photo fix stopped partway. These sandwiches still have the photo of the one next to them, or none.
        Keep this screen open until it finishes; if it stops again, tapping Fix carries on where it left off.
      </p>
      <button type="button" class="button" disabled={running || !left.length} onClick={apply} data-testid="photo-fix-apply">
        {running ? `Fixing… ${fixed} of ${rows.length}` : `Fix ${left.length} photos`}
      </button>
      {error && <p class="error" role="alert">{error}</p>}
      <details class="small">
        <summary>See every change</summary>
        <ul class="fix-list">
          {rows.map((r) => (
            <li key={r.visit.visit_id} class={done.has(r.visit.visit_id) ? 'fix-done' : ''}>
              <Thumb id={r.current} /><span aria-hidden="true">→</span>
              {r.asset ? <img class="fix-thumb" src={r.asset} alt="" loading="lazy" /> : <Thumb id={r.next} />}
              <a href={href({ name: 'sandwich', id: r.sandwichId })}>{name(r.sandwichId)}</a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function Review({ data, views, shops, confirmVisit, confirmShop, setPhoto, uploadPhoto, reload }: {
  data: Dataset; views: SandwichView[]; shops: Shop[];
  confirmVisit: (sandwichId: string, visitId: string) => Promise<void>;
  confirmShop: (shopId: string) => Promise<void>;
  setPhoto: (sandwichId: string, visitId: string, photoId: string) => Promise<void>;
  uploadPhoto: (photo: Blob) => Promise<string>;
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
      <PhotoFix data={data} views={views} setPhoto={setPhoto} uploadPhoto={uploadPhoto} onDone={reload} />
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
