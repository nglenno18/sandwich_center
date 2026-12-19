import { useMemo, useState } from 'preact/hooks';
import type { SaveVisitResult } from '../domain/api-types';
import { editableFields, sandwichEditPayload, type SandwichEdit } from '../domain/edit';
import { PREPS, SHAPES, type Dataset, type SandwichView } from '../domain/types';
import { ListSelect } from './fields';
import { formatDate, photoUrl } from './format';
import { href } from './route';
import { SaveCancelled, whileSaving } from '../data/saveLock';
import type { Writer } from './VisitForm';

/** Edit a sandwich's own details: name, shop, menu description, tags and comparisons. Visits are edited separately. */
export function SandwichForm({ v, data, all, writer, onSaved }: {
  v: SandwichView; data: Dataset; all: SandwichView[]; writer: Writer; onSaved: (r: SaveVisitResult) => void;
}) {
  const id = v.sandwich.sandwich_id;
  const [f, setF] = useState<SandwichEdit>(() => editableFields(v.sandwich));
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const set = <K extends keyof SandwichEdit>(k: K, val: SandwichEdit[K]) => setF({ ...f, [k]: val });

  const shops = useMemo(() => [...data.shops].sort((a, b) => a.name.localeCompare(b.name)), [data.shops]);
  const label = (x: SandwichView) => `${x.sandwich.homemade ? 'Homemade' : x.shop?.name ?? '?'} · ${x.sandwich.name}`;
  const others = useMemo(() => all.filter((x) => x.sandwich.sandwich_id !== id).sort((a, b) => label(a).localeCompare(label(b))), [all, id]);
  const byId = (sid: string) => all.find((x) => x.sandwich.sandwich_id === sid);
  // Saves go through an existing visit; every logged sandwich has at least one. A new photo goes on the visit picked here.
  const [visitId, setVisitId] = useState(v.latest?.visit_id ?? v.visits[v.visits.length - 1]?.visit_id);
  const photoVisit = v.visits.find((x) => x.visit_id === visitId);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const pickPhoto = (file: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(file);
    setPreview(file ? URL.createObjectURL(file) : '');
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!visitId) return;
    setError('');
    try {
      // The page is held (no Back, links or tabs) until the save is done.
      const saved = await whileSaving(async (signal) => {
        let photoId: string | undefined;
        if (photo) {
          setSaving('Uploading photo…');
          photoId = await writer.uploadPhoto(photo);
          if (signal.aborted) throw new SaveCancelled();
        }
        setSaving('Saving…');
        return writer.saveVisit(sandwichEditPayload(id, visitId, f, photoId));
      });
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving('');
    }
  };

  return (
    <form class="page form" onSubmit={submit} data-testid="sandwich-form">
      <a class="back" href={href({ name: 'sandwich', id })}>← Cancel</a>
      <h1>Edit sandwich</h1>
      {!visitId && <p class="note">This sandwich has no visits yet, so it can't be saved from here. Log a visit first.</p>}

      <section>
        <h2>Where</h2>
        <div class="segmented" role="radiogroup" aria-label="Kind of place">
          {[false, true].map((home) => (
            <button type="button" key={String(home)} role="radio" aria-checked={f.homemade === home} class={f.homemade === home ? 'on' : ''}
              onClick={() => set('homemade', home)}>{home ? 'Homemade' : 'Shop'}</button>
          ))}
        </div>
        {!f.homemade && (
          <label class="field"><span>Shop</span>
            <select required value={f.shop_id} aria-label="Shop" onChange={(e) => set('shop_id', (e.target as HTMLSelectElement).value)}>
              <option value="">Pick a shop…</option>
              {shops.map((s) => <option key={s.shop_id} value={s.shop_id}>{s.name}{s.geography ? ` · ${s.geography}` : ''}{s.status === 'wishlist' ? ' (want to try)' : ''}</option>)}
            </select></label>
        )}
      </section>

      <section>
        <h2>Photo</h2>
        {v.visits.length > 1 && (
          <label class="field"><span>Which visit</span>
            <select value={visitId} aria-label="Which visit" onChange={(e) => setVisitId((e.target as HTMLSelectElement).value)}>
              {[...v.visits].reverse().map((x, i) => (
                <option key={x.visit_id} value={x.visit_id}>Visit {v.visits.length - i} · {formatDate(x.date)}{x.photo_id ? ' · has a photo' : ''}</option>
              ))}
            </select></label>
        )}
        <div class="photo-edit">
          {preview ? <img class="thumb" src={preview} alt="New photo" />
            : photoVisit?.photo_id ? <img class="thumb" src={photoUrl(photoVisit.photo_id, 300)} alt="Current photo" />
            : <div class="thumb thumb-empty" aria-hidden="true">🥪</div>}
          <label class="button button-secondary photo-pick">
            {photo ? 'Choose another' : photoVisit?.photo_id ? 'Replace photo' : 'Add a photo'}
            <input type="file" accept="image/*" aria-label="Photo" class="visually-hidden"
              onChange={(e) => pickPhoto((e.target as HTMLInputElement).files?.[0] ?? null)} />
          </label>
          {photo && <button type="button" class="link" onClick={() => pickPhoto(null)}>Keep the old one</button>}
        </div>
      </section>

      <section>
        <h2>Sandwich</h2>
        {!f.homemade && (
          <div class="segmented kind-switch" role="radiogroup" aria-label="Kind of sandwich" data-testid="sandwich-kind">
            {[false, true].map((k) => (
              <button type="button" key={String(k)} role="radio" aria-checked={!!f.custom === k} class={!!f.custom === k ? 'on' : ''}
                onClick={() => set('custom', k)}>{k ? 'Built my own' : 'From the menu'}</button>
            ))}
          </div>
        )}
        <label class="field"><span>Name</span>
          <input required value={f.name} aria-label="Sandwich name" onInput={(e) => set('name', (e.target as HTMLInputElement).value)} /></label>
        <label class="field"><span>{f.custom && !f.homemade ? "What's on it" : 'Menu description'}</span>
          <textarea rows={3} value={f.description} aria-label={f.custom && !f.homemade ? "What's on it" : 'Menu description'} onInput={(e) => set('description', (e.target as HTMLTextAreaElement).value)} /></label>
        <div class="grid2">
          <label class="field"><span>Shape</span>
            <select value={f.shape} aria-label="Shape" onChange={(e) => set('shape', (e.target as HTMLSelectElement).value as SandwichEdit['shape'])}>
              <option value="">—</option>{SHAPES.map((s) => <option key={s}>{s}</option>)}
            </select></label>
          <label class="field"><span>Prep</span>
            <select value={f.prep} aria-label="Prep" onChange={(e) => set('prep', (e.target as HTMLSelectElement).value as SandwichEdit['prep'])}>
              <option value="">—</option>{PREPS.map((s) => <option key={s}>{s}</option>)}
            </select></label>
          <ListSelect label="Bread" options={data.lists.bread} value={f.bread} onChange={(val) => set('bread', val)} />
          <ListSelect label="Meat" options={data.lists.meat} value={f.meat} onChange={(val) => set('meat', val)} />
        </div>
      </section>

      <section>
        <h2>Compared to</h2>
        {f.compare_to.length > 0 && (
          <ul class="compare-edit">
            {f.compare_to.map((cid) => {
              const c = byId(cid);
              return (
                <li key={cid}>
                  <span>{c ? label(c) : cid}</span>
                  <button type="button" class="link" aria-label={`Remove ${c ? label(c) : cid}`}
                    onClick={() => set('compare_to', f.compare_to.filter((x) => x !== cid))}>Remove</button>
                </li>
              );
            })}
          </ul>
        )}
        <label class="field"><span>Add a comparison</span>
          <select value="" aria-label="Add a comparison" onChange={(e) => {
            const val = (e.target as HTMLSelectElement).value;
            if (val && !f.compare_to.includes(val)) set('compare_to', [...f.compare_to, val]);
          }}>
            <option value="">Pick a sandwich…</option>
            {others.filter((x) => !f.compare_to.includes(x.sandwich.sandwich_id)).map((x) => (
              <option key={x.sandwich.sandwich_id} value={x.sandwich.sandwich_id}>{label(x)}</option>
            ))}
          </select></label>
        <label class="field"><span>Comparison notes</span>
          <textarea rows={2} value={f.compare_text} aria-label="Comparison notes" onInput={(e) => set('compare_text', (e.target as HTMLTextAreaElement).value)} /></label>
      </section>

      <p class="muted small">Scores, dates and notes belong to each visit. Use “Edit visit” on the sandwich page for those.</p>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="form-actions">
        <button type="submit" class="button" disabled={!!saving || !visitId}>{saving || 'Save changes'}</button>
        <a href={href({ name: 'sandwich', id })}>Cancel</a>
      </div>
    </form>
  );
}
