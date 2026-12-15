import { scoreColor, scoreTextColor } from './format';

export function ScoreBadge({ score, draft, size = 'md' }: { score: number | null; draft?: boolean; size?: 'md' | 'lg' }) {
  return (
    <span class={`score score-${size}${draft ? ' score-draft' : ''}`} style={{ background: scoreColor(score), color: scoreTextColor(score) }}
      title={draft ? 'Draft score from the notes' : undefined} aria-label={score == null ? 'Unscored' : `Score ${score} out of 10${draft ? ', draft' : ''}`}>
      {score ?? '–'}
    </span>
  );
}
