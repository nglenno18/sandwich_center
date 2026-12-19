import { useMemo, useState } from 'preact/hooks';
import type { GeocodeResult, SandwichInput, SaveVisitInput, SaveVisitResult, ShopInput, VisitInput } from '../domain/api-types';
import { PREPS, SHAPES, type Dataset } from '../domain/types';
import { LineListEditor, ListSelect, PhotoPicker, ScorePicker } from './fields';
import { formatDate, photoUrl } from './format';
import { ScoreBadge } from './ScoreBadge';
import { href } from './route';
import { ShopFields } from './ShopFields';
import { SaveCancelled, whileSaving } from '../data/saveLock';
import { VisitTimeline } from './VisitTimeline';
import { looksGeneric } from '../domain/sandwichKind';
import { rankingVisit } from '../domain/logic';

export interface Writer {
  saveVisit: (d: SaveVisitInput) => Promise<SaveVisitResult>;
  uploadPhoto: (f: Blob) => Promise<string>;
  geocode: (q: string) => Promise<GeocodeResult>;
}

type ShopMode = 'existing' | 'new' | 'homemade';

export function todayLocal(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function VisitForm({ data, writer, onSaved, shopId: initialShop, sandwichId: initialSandwich, visitId, copyFrom }: {
  data: Dataset; writer: Writer; onSaved: (r: SaveVisitResult) => void; shopId?: string; sandwichId?: string; visitId?: string;
  /** Start a new visit as a copy of this one: same sandwich, scores, price, changes and notes, with today's date. */
  copyFrom?: string;
}) {
  const editing = visitId ? data.visits.find((v) => v.visit_id === visitId) : undefined;
  const copying = !editing && copyFrom ? data.visits.find((v) => v.visit_id === copyFrom) : undefined;
  /** The visit the form starts from: the one being edited, or the one being copied. */
  const source = editing ?? copying;
  const startSandwich = data.sandwiches.find((s) => s.sandwich_id === (source?.sandwich_id ?? initialSandwich));
  const startShopId = startSandwich?.shop_id || initialShop || '';

  const [shopMode, setShopMode] = useState<ShopMode>(startSandwich?.homemade ? 'homemade' : 'existing');
  const [shopId, setShopId] = useState(startShopId);
  const [newShop, setNewShop] = useState<ShopInput>({ chain: 'local' });
  const [sandwichId, setSandwichId] = useState(startSandwich?.sandwich_id ?? '');
  const [sandwich, setSandwich] = useState<SandwichInput>(() => (startSandwich ? {
    name: startSandwich.name, description: startSandwich.description, shape: startSandwich.shape, prep: startSandwich.prep,
    bread: startSandwich.bread, meat: startSandwich.meat, custom: !!startSandwich.custom,
  } : { name: '', shape: '', prep: '', bread: '', meat: '', custom: false }));
  const [visit, setVisit] = useState<VisitInput>(() => (source ? {
    date: editing ? source.date : todayLocal(), overall: source.overall, bread_score: source.bread_score, fillings_score: source.fillings_score,
    value_score: source.value_score, price: source.price, mods: source.mods, notes: source.notes,
  } : { date: todayLocal(), overall: null, bread_score: null, fillings_score: null, value_score: null, price: null, mods: '', notes: '' }));
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');

  const shops = useMemo(() => [...data.shops].sort((a, b) => a.name.localeCompare(b.name)), [data.shops]);
  /** Editing or copying: the shop and sandwich are already known, so the form leads with the visit. */
  const known = !!source && !!startSandwich;
  /** Built my own. Homemade is always his own, so the switch only applies at a shop. */
  const custom = shopMode !== 'homemade' && !!sandwich.custom;
  /** Sandwiches at this place of the kind picked: menu items, or his own builds. */
  const shopSandwiches = data.sandwiches.filter((s) => (shopMode === 'homemade' ? s.homemade : s.shop_id === shopId && !s.homemade)
    && !!s.custom === custom);

  /** Which score ranks this sandwich: the latest visit's. Says so when it helps him pick a score. */
  const scoreNote = (() => {
    if (!sandwichId) return '';
    const all = data.visits.filter((x) => x.sandwich_id === sandwichId);
    const when = (x: { date?: string | null }) => (x.date ? ` on ${formatDate(x.date)}` : '');
    if (editing) {
      const ranks = rankingVisit(all);
      return ranks && ranks.visit_id !== editing.visit_id
        ? `Your ranking uses your latest visit (${ranks.overall}${when(ranks)}), so this score won't move it.`
        : '';
    }
    const last = rankingVisit(all);
    return last ? `Last time you gave it ${last.overall}${when(last)}. Your newest visit's score is the one that ranks it.` : '';
  })();

  /** Set when typing a name linked it to a sandwich already logged at this place (so he can undo that). */
  const [autoMatched, setAutoMatched] = useState(false);
  /** A sandwich he already logged at this place under the same name, ignoring case and spaces. */
  const sameName = (name: string) => {
    const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
    // A build-your-own never links by name: his "Turkey Sandwich" isn't anyone else's.
    return key && !custom ? shopSandwiches.find((s) => s.name.trim().toLowerCase().replace(/\s+/g, ' ') === key) : undefined;
  };
  const typeName = (name: string) => {
    if (autoMatched && sameName(name)?.sandwich_id !== sandwichId) {
      // Kept typing past the match: it's a new sandwich after all, so don't rename the old one.
      setSandwichId('');
      setAutoMatched(false);
      setSandwich({ name, description: '', shape: '', prep: '', bread: '', meat: '', custom });
      return;
    }
    const match = !sandwichId && !editing ? sameName(name) : undefined;
    if (match) {
      // Same sandwich as before: link the visit to it and fill in its menu description and tags.
      pickSandwich(match.sandwich_id);
      setSandwich({ name, description: match.description, shape: match.shape, prep: match.prep, bread: match.bread, meat: match.meat, custom: false });
      setAutoMatched(true);
    } else {
      setSandwich({ ...sandwich, name });
    }
  };
  const unlinkMatch = () => {
    setSandwichId('');
    setAutoMatched(false);
    setSandwich({ ...sandwich, description: '', shape: '', prep: '', bread: '', meat: '' });
  };

  const pickSandwich = (id: string, kind = custom) => {
    setAutoMatched(false);
    setSandwichId(id);
    const s = data.sandwiches.find((x) => x.sandwich_id === id);
    setSandwich(s ? { name: s.name, description: s.description, shape: s.shape, prep: s.prep, bread: s.bread, meat: s.meat, custom: !!s.custom }
      : { name: '', shape: '', prep: '', bread: '', meat: '', custom: kind });
  };

  /**
   * Switch between a menu item and his own build. Editing changes the sandwich's kind; a new
   * visit linked to a listing starts over as a new sandwich of the other kind, keeping the typed name.
   */
  const setKind = (next: boolean) => {
    if (next === custom) return;
    if (editing || !sandwichId) {
      setSandwich({ ...sandwich, custom: next });
      return;
    }
    setAutoMatched(false);
    setSandwichId('');
    setSandwich({ name: sandwich.name, description: '', shape: '', prep: '', bread: '', meat: '', custom: next });
  };
  const suggestCustom = shopMode !== 'homemade' && !custom && !known && (!sandwichId || autoMatched) && looksGeneric(sandwich.name ?? '', [...data.lists.meat, ...data.lists.bread]);

  const submit = async (e: Event) => {
    e.preventDefault();
    setError('');
    try {
      // The page is held (no Back, links or tabs) until the save is done; navigating to the result comes after.
      const saved = await whileSaving(async (signal) => {
      let photo_id: string | undefined;
      if (photo) {
        setSaving('Uploading photo…');
        photo_id = await writer.uploadPhoto(photo);
        if (signal.aborted) throw new SaveCancelled();
      }
      setSaving('Saving…');
      const payload: SaveVisitInput = {
        shop_id: shopMode === 'existing' ? shopId : undefined,
        new_shop: shopMode === 'new' ? newShop : undefined,
        sandwich: {
          ...sandwich, sandwich_id: sandwichId || undefined, homemade: shopMode === 'homemade', custom,
          // Linked by typing its name: keep the sandwich's own spelling ("italian" shouldn't rename "Italian").
          ...(autoMatched ? { name: data.sandwiches.find((x) => x.sandwich_id === sandwichId)?.name ?? sandwich.name } : {}),
        },
        visit: {
          ...visit, visit_id: visitId, score_status: 'confirmed', date: visit.date || null,
          ...(photo_id ? { photo_id } : {}),
        },
      };
      return writer.saveVisit(payload);
      });
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving('');
    }
  };

  const setV = (k: keyof VisitInput) => (val: unknown) => setVisit({ ...visit, [k]: val });

  const editShop = startSandwich?.shop_id ? data.shops.find((x) => x.shop_id === startSandwich.shop_id) : undefined;
  const cancelHref = source ? href({ name: 'sandwich', id: source.sandwich_id }) : href({ name: 'home' });

  const sandwichSection = (
    <section class="form-card">
      <h2 class="form-card-title">{known ? 'Sandwich details' : 'Sandwich'}</h2>
      {known && <p class="form-card-hint">Changes here apply to every visit of this sandwich.</p>}
      {shopMode !== 'homemade' && <>
      <div class="segmented kind-switch" role="radiogroup" aria-label="Kind of sandwich" data-testid="sandwich-kind">
        {[false, true].map((k) => (
          <button type="button" key={String(k)} role="radio" aria-checked={custom === k} class={custom === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k ? 'Built my own' : 'From the menu'}
          </button>
        ))}
      </div>
      <p class="form-card-hint kind-hint" data-testid="kind-hint">
        {custom
          ? 'Your own build. It stays yours and never links to another sandwich with the same name.'
          : 'A menu item. One listing per shop, shared with everyone who logs it.'}
      </p>
      </>}
      {!editing && shopSandwiches.length > 0 && (
        <label class="field"><span>{custom ? 'One of your builds here?' : 'Already listed here?'}</span>
          <select value={sandwichId} onChange={(e) => pickSandwich((e.target as HTMLSelectElement).value)} aria-label="Sandwich">
            <option value="">{custom ? 'New build' : 'New sandwich'}</option>
            {shopSandwiches.map((s) => <option key={s.sandwich_id} value={s.sandwich_id}>{s.name}</option>)}
          </select></label>
      )}
      <label class="field"><span>Name</span>
        <input required value={sandwich.name ?? ''} onInput={(e) => typeName((e.target as HTMLInputElement).value)} aria-label="Sandwich name" /></label>
      {autoMatched && (
        <p class="note match-note" data-testid="name-match">
          This sandwich is already listed at this shop, so its menu description and tags are filled in.{' '}
          <button type="button" class="link" onClick={unlinkMatch}>It's a different sandwich</button>
        </p>
      )}
      {suggestCustom && (
        <p class="note match-note" data-testid="generic-hint">
          "{sandwich.name?.trim()}" sounds like something you put together. If it isn't a named menu item, log it as your own build
          so it doesn't get mixed up with anyone else's.{' '}
          <button type="button" class="link" onClick={() => setKind(true)}>Built my own</button>
        </p>
      )}
      <label class="field"><span>{custom ? "What's on it" : 'Menu description'}</span>
        <textarea rows={2} value={sandwich.description ?? ''} aria-label={custom ? "What's on it" : 'Menu description'}
          placeholder={custom ? 'Your build: bread, meat, cheese, toppings' : "What's on it, as the menu says"}
          onInput={(e) => setSandwich({ ...sandwich, description: (e.target as HTMLTextAreaElement).value })} />
        <small class="field-hint">{custom
          ? 'Kept with your build. Anything different this time goes under Changes.'
          : 'Saved with the sandwich, so it fills in the next time you log it.'}</small></label>
      <div class="grid2">
        <label class="field"><span>Shape</span>
          <select value={sandwich.shape ?? ''} aria-label="Shape" onChange={(e) => setSandwich({ ...sandwich, shape: (e.target as HTMLSelectElement).value as SandwichInput['shape'] })}>
            <option value="">—</option>{SHAPES.map((s) => <option key={s}>{s}</option>)}
          </select></label>
        <label class="field"><span>Prep</span>
          <select value={sandwich.prep ?? ''} aria-label="Prep" onChange={(e) => setSandwich({ ...sandwich, prep: (e.target as HTMLSelectElement).value as SandwichInput['prep'] })}>
            <option value="">—</option>{PREPS.map((s) => <option key={s}>{s}</option>)}
          </select></label>
        <ListSelect label="Bread" options={data.lists.bread} value={sandwich.bread ?? ''} onChange={(v) => setSandwich({ ...sandwich, bread: v })} />
        <ListSelect label="Meat" options={data.lists.meat} value={sandwich.meat ?? ''} onChange={(v) => setSandwich({ ...sandwich, meat: v })} />
      </div>
    </section>
  );

  return (
    <form class="page form visit-form" onSubmit={submit} data-testid="visit-form">
      <a class="back" href={cancelHref}>← Cancel</a>
      <div class="form-title-row">
        <h1>{editing ? 'Edit visit' : copying ? 'Copy visit' : 'Log a sandwich'}</h1>
        {editing && (
          <a class="pill-link" href={href({ name: 'add', copyFrom: editing.visit_id })} data-testid="copy-visit"
            title="Start a new visit with these scores, changes and notes"><span aria-hidden="true">⧉</span> Copy as new visit</a>
        )}
      </div>

      {source && startSandwich && (
        <div class="form-context" data-testid="edit-context">
          <span class="form-context-photo">
            {source.photo_id ? <img src={photoUrl(source.photo_id, 200)} alt="" /> : <span aria-hidden="true">🥪</span>}
          </span>
          <span class="form-context-body">
            <span class="form-context-shop" data-testid="edit-shop">
              <span aria-hidden="true">{startSandwich.homemade ? '🏠' : '🏪'}</span>
              {startSandwich.homemade ? 'Homemade' : editShop?.name ?? 'Unknown shop'}
            </span>
            <strong class="form-context-sandwich">{startSandwich.name}</strong>
            <span class="muted">{[copying ? `Copied from ${source.date ? formatDate(source.date) : 'an undated visit'}` : source.date ? formatDate(source.date) : 'Undated', startSandwich.homemade ? '' : editShop?.geography].filter(Boolean).join(' · ')}</span>
          </span>
          {visit.overall != null && <ScoreBadge score={visit.overall} />}
        </div>
      )}

      {copying && <p class="note form-copy-note" data-testid="copy-note">A new visit with the same scores, price, changes and notes. Set its date, change anything that was different, and save.</p>}

      {!known && (
        <section class="form-card">
          <h2 class="form-card-title">Where</h2>
          <div class="segmented" role="radiogroup" aria-label="Kind of place">
            {(['existing', 'new', 'homemade'] as ShopMode[]).map((m) => (
              <button type="button" key={m} role="radio" aria-checked={shopMode === m} class={shopMode === m ? 'on' : ''}
                onClick={() => { setShopMode(m); pickSandwich(''); }}>
                {m === 'existing' ? 'Known shop' : m === 'new' ? 'New shop' : 'Homemade'}
              </button>
            ))}
          </div>
          {shopMode === 'existing' && (
            <label class="field"><span>Shop</span>
              <select required value={shopId} onChange={(e) => { setShopId((e.target as HTMLSelectElement).value); pickSandwich(''); }} aria-label="Shop">
                <option value="">Pick a shop…</option>
                {shops.map((s) => <option key={s.shop_id} value={s.shop_id}>{s.name}{s.geography ? ` · ${s.geography}` : ''}{s.status === 'wishlist' ? ' (want to try)' : ''}</option>)}
              </select></label>
          )}
          {shopMode === 'new' && <ShopFields shop={newShop} setShop={setNewShop} geocode={writer.geocode} />}
        </section>
      )}

      {!known && sandwichSection}

      <section class="form-card">
        <h2 class="form-card-title">Scores</h2>
        <ScorePicker label="Overall (1–10)" name="overall" max={10} halves value={visit.overall ?? null} onChange={setV('overall')} />
        {scoreNote && <p class="score-last" data-testid="score-last">{scoreNote}</p>}
        <div class="score-rows">
          <ScorePicker label="Bread" groupLabel="Bread score" name="bread" max={5} value={visit.bread_score ?? null} onChange={setV('bread_score')} />
          <ScorePicker label="Fillings" groupLabel="Fillings score" name="fillings" max={5} value={visit.fillings_score ?? null} onChange={setV('fillings_score')} />
          <ScorePicker label="Value" groupLabel="Value score" name="value" max={5} value={visit.value_score ?? null} onChange={setV('value_score')} />
        </div>
      </section>

      <section class="form-card">
        <h2 class="form-card-title">When and how much</h2>
        <div class="grid2">
          <label class="field"><span>Date</span>
            <input type="date" value={visit.date ?? ''} required={!editing} aria-label="Date" autoFocus={!!copying} onInput={(e) => setV('date')((e.target as HTMLInputElement).value || null)} /></label>
          <label class="field"><span>Price</span>
            <span class="money"><span class="money-sign" aria-hidden="true">$</span><PriceInput value={visit.price ?? null} onChange={setV('price')} /></span></label>
        </div>
      </section>

      <section class="form-card">
        <h2 class="form-card-title">Changes you asked for</h2>
        <p class="form-card-hint">Swaps, extras, or anything you left off.</p>
        <LineListEditor label="Changes" itemLabel="Change" addLabel="Add a change" placeholder="e.g. No mayo, add giardiniera" icon="✎"
          value={visit.mods ?? ''} onChange={setV('mods')} testid="mods-editor" />
      </section>

      <section class="form-card">
        <h2 class="form-card-title">Notes</h2>
        <p class="form-card-hint">Bread, quality, taste: one thought per line.</p>
        <LineListEditor label="Notes" itemLabel="Note" addLabel="Add a note" placeholder="e.g. Bread was perfectly toasted" icon="•"
          value={visit.notes ?? ''} onChange={setV('notes')} testid="notes-editor" />
      </section>

      <section class="form-card">
        <h2 class="form-card-title">Photo</h2>
        <PhotoPicker current={editing?.photo_id ? photoUrl(editing.photo_id, 300) : undefined} file={photo} onPick={setPhoto}
          alt={photo ? 'New photo' : 'Current photo'} />
      </section>

      {source && (() => {
        const all = data.visits.filter((x) => x.sandwich_id === source.sandwich_id);
        return all.length > 1 && (
          <div class="form-card form-card-timeline">
            <VisitTimeline visits={all} canEdit currentId={editing?.visit_id}/>
          </div>
        );
      })()}

      {known && sandwichSection}

      {error && <p class="error" role="alert">{error}</p>}
      <div class="form-actions">
        <a class="button button-secondary" href={cancelHref}>Cancel</a>
        <button type="submit" class="button form-save" disabled={!!saving}>{saving || (editing ? 'Save changes' : copying ? 'Save new visit' : 'Save sandwich')}</button>
      </div>
    </form>
  );
}

/** Parses typed price text ("13", "13.", "13.5", "$13,50") into dollars, or null when blank or unreadable. */
export function parsePrice(text: string): number | null {
  const t = text.replace(/[$\s]/g, '').replace(',', '.');
  if (t === '' || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * A text field with the decimal keypad, holding exactly what was typed. A number input
 * re-rendered from the parsed value drops a trailing "." on Android, so "13." became "13".
 */
function PriceInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value == null ? '' : String(value));
  return (
    <input type="text" inputMode="decimal" autoComplete="off" value={text} aria-label="Price" placeholder="0.00"
      onInput={(e) => {
        const raw = (e.target as HTMLInputElement).value.replace(/[^0-9.,$]/g, '');
        setText(raw);
        onChange(parsePrice(raw));
      }}
      onBlur={() => { const n = parsePrice(text); setText(n == null ? '' : String(n)); }} />
  );
}
