import { useState } from 'preact/hooks';

/** Whole-number buttons; with `halves`, a "+½" button turns the picked number into a half point (8 → 8.5). */
export function ScorePicker({ label, max, value, onChange, name, halves }: {
  label: string; max: number; value: number | null; onChange: (v: number | null) => void; name: string; halves?: boolean;
}) {
  const whole = value == null ? null : Math.floor(value);
  const isHalf = value != null && value !== whole;
  return (
    <fieldset class="score-picker">
      <legend>{label}{value != null && isHalf ? <span class="score-picked"> · {value}</span> : null}</legend>
      <div class="score-buttons" role="radiogroup" aria-label={label}>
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
