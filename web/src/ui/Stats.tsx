import { computeStats, type AvgRow } from '../domain/stats';
import type { SandwichView } from '../domain/types';

/** Horizontal bars: one hue, value labelled at the bar end, scale fixed 0–10 so charts compare. */
function AvgBars({ title, rows, max = 8 }: { title: string; rows: AvgRow[]; max?: number }) {
  if (!rows.length) return null;
  const shown = rows.slice(0, max);
  return (
    <section class="chart" data-testid={`chart-${title}`}>
      <h2>{title}</h2>
      <ul class="hbars">
        {shown.map((r) => (
          <li key={r.label} title={`${r.label}: average ${r.avg.toFixed(1)} from ${r.count} sandwich${r.count === 1 ? '' : 'es'}`}>
            <span class="hbar-label">{r.label}</span>
            <span class="hbar-track"><span class="hbar" style={{ width: `${(r.avg / 10) * 100}%` }} /></span>
            <span class="hbar-value">{r.avg.toFixed(1)} <span class="muted">· {r.count}</span></span>
          </li>
        ))}
      </ul>
      {rows.length > max && <p class="muted small">+{rows.length - max} more</p>}
    </section>
  );
}

export function Stats({ views }: { views: SandwichView[] }) {
  const s = computeStats(views);
  const maxYear = Math.max(1, ...s.visitsPerYear.map((y) => y.count));
  return (
    <section class="page stats">
      <h1>Stats</h1>
      <div class="tiles">
        <div class="tile"><span class="tile-num">{s.totals.sandwiches}</span><span class="muted">sandwiches</span></div>
        <div class="tile"><span class="tile-num">{s.totals.shops}</span><span class="muted">shops</span></div>
        <div class="tile"><span class="tile-num">{s.totals.visits}</span><span class="muted">visits</span></div>
        <div class="tile"><span class="tile-num">{s.totals.avg != null ? s.totals.avg.toFixed(1) : '–'}</span><span class="muted">avg score</span></div>
      </div>
      <p class="muted small">Averages use each sandwich's latest score. Bars run 0–10; the small number is how many sandwiches.</p>
      <AvgBars title="Top shops" rows={s.topShops} />
      <AvgBars title="Chain vs local" rows={s.chainVsLocal} />
      <AvgBars title="By bread" rows={s.byBread} />
      <AvgBars title="By meat" rows={s.byMeat} />
      <AvgBars title="By area" rows={s.byGeography} max={10} />
      <section class="chart" data-testid="chart-years">
        <h2>Visits per year</h2>
        <div class="vbars" role="list">
          {s.visitsPerYear.map((y) => (
            <div class="vbar-col" role="listitem" key={y.label} title={`${y.label}: ${y.count} visit${y.count === 1 ? '' : 's'}`}>
              <span class="vbar-value">{y.count}</span>
              <span class={`vbar${y.label === 'Undated' ? ' vbar-undated' : ''}`} style={{ height: `${(y.count / maxYear) * 100}%` }} />
              <span class="vbar-label">{y.label}</span>
            </div>
          ))}
        </div>
      </section>
    </section>
  );
}
