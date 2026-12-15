import type { DrillKind } from '../domain/drill';
import { computeStats, type AvgRow } from '../domain/stats';
import type { SandwichView } from '../domain/types';
import { href } from './route';

const drillHref = (kind: DrillKind, value = '') => href({ name: 'drill', kind, value });

/** Horizontal bars: one hue, value labelled at the bar end, scale fixed 0–10 so charts compare. Each row opens its sandwiches. */
function AvgBars({ title, rows, kind, max = 8, hint }: { title: string; rows: AvgRow[]; kind: DrillKind; max?: number; hint?: string }) {
  if (!rows.length) return null;
  const shown = rows.slice(0, max);
  return (
    <section class="chart" data-testid={`chart-${title}`}>
      <h2>{title}{hint && <span class="muted small chart-hint"> · {hint}</span>}</h2>
      <ul class="hbars">
        {shown.map((r) => (
          <li key={r.label}>
            <a class="hbar-row" href={drillHref(kind, r.label)}
              title={`${r.label}: average ${r.avg.toFixed(1)} from ${r.count} sandwich${r.count === 1 ? '' : 'es'}`}>
              <span class="hbar-label">{r.label}</span>
              <span class="hbar-track"><span class="hbar" style={{ width: `${(r.avg / 10) * 100}%` }} /></span>
              <span class="hbar-value">{r.avg.toFixed(1)} <span class="muted">· {r.count}</span></span>
            </a>
          </li>
        ))}
      </ul>
      {rows.length > max && <p class="muted small">+{rows.length - max} more</p>}
    </section>
  );
}

function Tile({ num, label, to }: { num: string | number; label: string; to: string }) {
  return <a class="tile" href={to}><span class="tile-num">{num}</span><span class="muted">{label}</span></a>;
}

export function Stats({ views }: { views: SandwichView[] }) {
  const s = computeStats(views);
  const maxYear = Math.max(1, ...s.visitsPerYear.map((y) => y.count));
  return (
    <section class="page stats">
      <h1>Stats</h1>
      <div class="tiles">
        <Tile num={s.totals.sandwiches} label="sandwiches" to={drillHref('all')} />
        <Tile num={s.totals.shops} label="shops" to={drillHref('shops')} />
        <Tile num={s.totals.visits} label="visits" to={drillHref('visits')} />
        <Tile num={s.totals.avg != null ? s.totals.avg.toFixed(1) : '–'} label="avg score" to={drillHref('all')} />
      </div>
      <p class="muted small">Tap anything to see the sandwiches behind it. Averages use each sandwich's latest score. Bars run 0–10; the small number is how many sandwiches.</p>
      <AvgBars title="Top shops" rows={s.topShops} kind="shop" />
      <AvgBars title="Chain vs local" rows={s.chainVsLocal} kind="chain" />
      <AvgBars title="By bread" rows={s.byBread} kind="bread" />
      <AvgBars title="By meat" rows={s.byMeat} kind="meat" />
      <AvgBars title="By area" rows={s.byGeography} kind="area" max={40} hint="tap for a map" />
      <section class="chart" data-testid="chart-years">
        <h2>Visits per year</h2>
        <div class="vbars">
          {s.visitsPerYear.map((y) => (
            <a class="vbar-col" key={y.label} href={drillHref('year', y.label)} title={`${y.label}: ${y.count} visit${y.count === 1 ? '' : 's'}`}>
              <span class="vbar-value">{y.count}</span>
              <span class={`vbar${y.label === 'Undated' ? ' vbar-undated' : ''}`} style={{ height: `${(y.count / maxYear) * 100}%` }} />
              <span class="vbar-label">{y.label}</span>
            </a>
          ))}
        </div>
      </section>
    </section>
  );
}
