import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { DropChoice } from '../domain/rescore';
import { scoreColor, scoreTextColor } from './format';

const fmt = (s: number) => String(s);
/** "a 9", "an 8.5" */
const a = (s: number) => `${String(s).startsWith('8') ? 'an' : 'a'} ${fmt(s)}`;

/** Where it landed is next to a different score: which score does it get? */
export function ScoreChoice({ name, choice, onPick, onCancel }: {
  name: string; choice: DropChoice; onPick: (score: number) => void; onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);

  const { options, current, above, below, aboveName, belowName } = choice;
  const where = above != null && below != null ? `between ${a(above)} and ${a(below)}`
    : above != null ? `below ${a(above)}` : below != null ? `above ${a(below)}` : 'here';
  const label = (s: number) => {
    const parts: string[] = [];
    if (s === current) parts.push('keep');
    // Picking a neighbour's score keeps it right where he dropped it, ranked among those scores.
    if (s === above && aboveName) parts.push(`${a(s)}, just under ${aboveName}`);
    else if (s === below && belowName) parts.push(`${a(s)}, just over ${belowName}`);
    return parts.join(' · ');
  };
  // His current score first when it's an option, then the rest high to low.
  const ordered = current != null && options.includes(current) ? [current, ...options.filter((s) => s !== current)] : options;
  return (
    <div class="popup-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div class="popup score-choice" role="dialog" aria-modal="true" aria-label="Pick a score" data-testid="score-choice">
        <header class="popup-head">
          <div>
            <h2>{current != null && options.includes(current) ? `Keep at ${fmt(current)} or ${options.some((s) => s > current) ? 'bump' : 'drop'} it?` : 'Pick its new score'}</h2>
            <div class="muted small">{name} landed {where}.</div>
          </div>
        </header>
        <div class="score-options">
          {ordered.map((s, i) => (
            <button key={s} ref={i === 0 ? first : undefined} type="button" class={`score-option${s === current ? ' score-option-now' : ''}`}
              onClick={() => onPick(s)} data-testid={`score-option-${s}`}>
              <span class="score score-md" style={{ background: scoreColor(s), color: scoreTextColor(s) }}>{fmt(s)}</span>
              <span>{label(s) || (s === current ? 'keep' : a(s))}</span>
            </button>
          ))}
        </div>
        <button type="button" class="link score-cancel" onClick={onCancel} data-testid="score-cancel">Cancel, leave it where it was</button>
      </div>
    </div>
  );
}
