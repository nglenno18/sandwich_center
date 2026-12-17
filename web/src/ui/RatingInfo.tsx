import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { MIN_BASIS, type Prediction } from '../domain/predict';
import { scoreColor, scoreTextColor } from './format';

const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 'es'}`;

const CONFIDENCE: Record<Prediction['confidence'], string> = {
  high: 'Lots of your sandwiches are from places like this, so the guess is fairly solid.',
  medium: 'A handful of your sandwiches are from places like this, so treat it as a decent hint.',
  low: 'Few of your sandwiches are from places like this, so it stays close to your overall average.',
};

/** The pop-up that explains a predicted rating line by line, so the numbers add up to the score. */
export function RatingPopup({ p, name, tried, onClose }: { p: Prediction | null; name: string; tried?: boolean; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, []);

  return (
    <div class="popup-backdrop" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div class="popup" role="dialog" aria-modal="true" aria-label={`Claude's rating for ${name}`} data-testid="rating-popup">
        <header class="popup-head">
          {p && <span class="claude-score claude-score-lg" style={{ background: scoreColor(p.score), color: scoreTextColor(p.score) }}>{p.score.toFixed(1)}</span>}
          <div>
            <h2>Claude's rating</h2>
            <div class="muted small">{name}</div>
          </div>
          <button ref={close} type="button" class="shop-card-close" aria-label="Close" onClick={onClose}>×</button>
        </header>
        {!p ? (
          <p>Claude needs at least {MIN_BASIS} scored sandwiches from other shops before it can guess a score here. Score a few more and it will show up.</p>
        ) : (
          <>
            <p class="small">
              This is the score Claude expects you'd give {tried ? 'this place next time, from your scores here and at your other shops' : 'this place if you tried it'}.
              It's worked out from your own scores, not from reviews.
            </p>
            <table class="rating-math">
              <tbody>
                <tr>
                  <td>Your average across {plural(p.basis, 'sandwich')}{tried ? ' at other shops' : ''}</td>
                  <td class="num">{p.base.toFixed(1)}</td>
                </tr>
                {p.reasons.map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}<div class="muted small">You average {r.avg.toFixed(1)} over {plural(r.n, 'sandwich')}</div></td>
                    <td class={`num ${r.effect >= 0 ? 'up' : 'down'}`}>{sign(r.effect)}</td>
                  </tr>
                ))}
                {Math.abs(p.small) >= 0.05 && <tr><td>Smaller factors</td><td class="num">{sign(p.small)}</td></tr>}
                <tr class="total"><td>Claude's rating</td><td class="num">{p.score.toFixed(1)}</td></tr>
              </tbody>
            </table>
            <p class="small"><strong>{p.confidence[0].toUpperCase() + p.confidence.slice(1)} confidence.</strong> {CONFIDENCE[p.confidence]}</p>
            <details class="small">
              <summary>How each adjustment is sized</summary>
              <p>
                Each line compares your average for that group (chain or local, the same area, city or suburbs, shops within about a mile,
                and for shops you've tried, the breads and meats you ordered) with your overall average. Small groups are pulled toward zero,
                so one great sandwich somewhere else doesn't swing the guess. Area, city and nearby often count the same shops,
                so those are trimmed by 20% before they're added. Your own scores at this shop count the most: one sandwich
                moves the rating half way to it, two move it two thirds of the way. Lines are rounded, so they can be 0.1 off the total.
              </p>
            </details>
          </>
        )}
      </div>
    </div>
  );
}

/** Claude's rating as a dotted badge. Tap it for the pop-up that explains it. */
export function GuessBadge({ p, name, tried, label }: { p: Prediction | null; name: string; tried?: boolean; label?: boolean }) {
  const [open, setOpen] = useState(false);
  const badge = p
    ? <span class="claude-score" style={{ background: scoreColor(p.score), color: scoreTextColor(p.score) }}>{p.score.toFixed(1)}</span>
    : <span class="claude-score claude-score-none">–</span>;
  return (
    <>
      <button type="button" class={`guess-btn${label ? ' guess-btn-label' : ''}`} data-testid="guess-badge"
        aria-label={p ? `Claude's rating ${p.score.toFixed(1)}, how it was worked out` : 'Why there is no Claude rating yet'}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}>
        {badge}
        {label && p && <span><strong>Claude's rating</strong> <span class="muted">· {p.confidence} confidence · tap for why</span></span>}
      </button>
      {open && <RatingPopup p={p} name={name} tried={tried} onClose={() => setOpen(false)} />}
    </>
  );
}
