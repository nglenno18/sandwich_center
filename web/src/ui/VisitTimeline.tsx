import { compareDates } from '../domain/logic';
import type { Visit } from '../domain/types';
import { toLines } from './fields';
import { formatDate, scoreColor } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';

/**
 * Every time he had this sandwich, newest first, one row each: date, score and the first note.
 * Shown on the sandwich page and on Edit visit, so the full history is there even when visits differ.
 */
export function VisitTimeline({ visits, canEdit, currentId, title = 'Every time you had it' }: {
  visits: Visit[]; canEdit: boolean; currentId?: string; title?: string;
}) {
  const rows = [...visits].sort(compareDates).reverse();
  return (
    <section class="timeline" data-testid="visit-timeline">
      <h2>{title} <span class="muted timeline-count">· {rows.length} time{rows.length === 1 ? '' : 's'}</span></h2>
      <ol class="timeline-list">
        {rows.map((x) => {
          const note = toLines(x.notes)[0] ?? toLines(x.mods)[0] ?? '';
          const body = (
            <>
              <span class="timeline-dot" aria-hidden="true" style={x.overall != null ? { background: scoreColor(x.overall) } : undefined} />
              <span class="timeline-date">{x.date ? formatDate(x.date) : 'Undated'}</span>
              <span class="timeline-note">{x.visit_id === currentId ? <strong>Editing now</strong> : note}</span>
              <ScoreBadge score={x.overall} draft={x.score_status === 'draft'} />
            </>
          );
          return (
            <li key={x.visit_id} class={x.visit_id === currentId ? 'timeline-current' : ''}>
              {canEdit && x.visit_id !== currentId
                ? <a class="timeline-row" href={href({ name: 'edit', visitId: x.visit_id })}>{body}</a>
                : <div class="timeline-row">{body}</div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
