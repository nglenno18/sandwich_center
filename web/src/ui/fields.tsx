import { useState } from 'preact/hooks';

/** Whole-number buttons; with `halves`, a "+½" button turns the picked number into a half point (8 → 8.5). */
export function ScorePicker({ label, max, value, onChange, name, halves, groupLabel }: {
  label: string; max: number; value: number | null; onChange: (v: number | null) => void; name: string; halves?: boolean;
  /** Screen-reader name for the buttons, when the shown label is shortened (default: the label). */
  groupLabel?: string;
}) {
  const whole = value == null ? null : Math.floor(value);
  const isHalf = value != null && value !== whole;
  return (
    <fieldset class="score-picker">
      <legend>{label}{value != null && isHalf ? <span class="score-picked"> · {value}</span> : null}</legend>
      <div class="score-buttons" role="radiogroup" aria-label={groupLabel ?? label}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <button type="button" key={n} role="radio" aria-checked={whole === n} data-testid={`${name}-${n}`}
            class={`score-btn${whole === n ? ' on' : ''}`} onClick={() => onChange(whole === n && !isHalf ? null : n)}>{n}</button>
        ))}
        {halves && (
          <button type="button" aria-pressed={isHalf} data-testid={`${name}-half`} disabled={whole == null || whole >= max}
            class={`score-btn score-half${isHalf ? ' on' : ''}`} onClick={() => whole != null && onChange(isHalf ? whole : whole + 0.5)}
            aria-label={isHalf ? `Back to ${whole}` : `Make it ${whole ?? ''}.5`}>+½</button>
        )}
      </div>
    </fieldset>
  );
}

/** A select with the known values plus "Add new…", which swaps in a text box (R12). */
export function ListSelect({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  const [adding, setAdding] = useState(value !== '' && !options.includes(value));
  return (
    <label class="field">
      <span>{label}</span>
      {adding ? (
        <span class="inline">
          <input value={value} placeholder={`New ${label.toLowerCase()}`} onInput={(e) => onChange((e.target as HTMLInputElement).value)} aria-label={label} />
          <button type="button" class="link" onClick={() => { setAdding(false); onChange(''); }}>List</button>
        </span>
      ) : (
        <select value={value} aria-label={label} onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          if (v === '__new__') { setAdding(true); onChange(''); } else onChange(v);
        }}>
          <option value="">—</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__new__">Add new…</option>
        </select>
      )}
    </label>
  );
}

/** Splits stored newline text into its non-blank lines. */
export function toLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
}

/**
 * One row per line instead of a "one per line" text box: each line can be edited or removed,
 * and the box at the bottom adds a new one (Enter adds it and stays put for the next).
 * What's typed in the add box counts too, so saving without pressing Enter keeps it.
 */
export function LineListEditor({ label, itemLabel, addLabel, placeholder, value, onChange, icon, testid }: {
  label: string; itemLabel: string; addLabel: string; placeholder: string; value: string;
  onChange: (v: string) => void; icon: string; testid: string;
}) {
  const [items, setItems] = useState<string[]>(() => toLines(value));
  const [draft, setDraft] = useState('');
  const emit = (next: string[], d: string) => onChange([...next, d].map((l) => l.trim()).filter(Boolean).join('\n'));
  const setItem = (i: number, t: string) => { const next = items.map((x, j) => (j === i ? t : x)); setItems(next); emit(next, draft); };
  const remove = (i: number) => { const next = items.filter((_, j) => j !== i); setItems(next); emit(next, draft); };
  const add = () => {
    if (!draft.trim()) return;
    const next = [...items, draft.trim()];
    setItems(next); setDraft(''); emit(next, '');
  };
  return (
    <div class="lines" data-testid={testid} role="group" aria-label={label}>
      <ul class="lines-list">
        {items.map((t, i) => (
          <li class="line-item" key={i}>
            <span class="line-icon" aria-hidden="true">{icon}</span>
            <input value={t} aria-label={`${itemLabel} ${i + 1}`} enterkeyhint="done" 
              onInput={(e) => setItem(i, (e.target as HTMLInputElement).value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
              onBlur={() => { if (!t.trim()) remove(i); }} />
            <button type="button" class="line-remove" aria-label={`Remove ${itemLabel.toLowerCase()} ${i + 1}`} onClick={() => remove(i)}>×</button>
          </li>
        ))}
      </ul>
      <div class="line-add">
        <span class="line-icon line-icon-add" aria-hidden="true">+</span>
        {/* enterkeyhint: Android keyboards otherwise show a "next field" key (→|) that skips past this box
            instead of adding; this makes it an Enter key that adds the line. Leaving the box with text in it adds it too. */}
        <input value={draft} placeholder={placeholder} aria-label={addLabel} enterkeyhint="enter" autoComplete="off"
          onInput={(e) => { const d = (e.target as HTMLInputElement).value; setDraft(d); emit(items, d); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); add(); } }}
          onBlur={add} />
        <button type="button" class="line-add-btn" disabled={!draft.trim()} onClick={add}>Add</button>
      </div>
    </div>
  );
}

/** A photo slot: shows the current or newly picked photo, with a button to choose or replace it. */
export function PhotoPicker({ current, file, onPick, alt }: { current?: string; file: File | null; onPick: (f: File | null) => void; alt: string }) {
  const [preview, setPreview] = useState('');
  const pick = (f: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : '');
    onPick(f);
  };
  const src = preview || current;
  return (
    <div class={`photo-pick${src ? '' : ' photo-pick-empty'}`}>
      {src ? <img src={src} alt={alt} /> : <span class="photo-pick-icon" aria-hidden="true">📷</span>}
      <div class="photo-pick-body">
        <strong>{file ? 'New photo picked' : src ? 'Photo' : 'No photo yet'}</strong>
        <span class="muted">{file ? file.name : src ? 'Shown on the sandwich page' : 'Add one from your camera roll'}</span>
        <span class="photo-pick-actions">
          <label class="button button-secondary button-sm">
            {src ? 'Replace' : 'Add photo'}
            <input class="visually-hidden" type="file" accept="image/*" aria-label="Photo" onChange={(e) => { const el = e.target as HTMLInputElement; pick(el.files?.[0] ?? null); el.value = ''; }} />
          </label>
          {file && <button type="button" class="link" onClick={() => pick(null)}>Undo</button>}
        </span>
      </div>
    </div>
  );
}
