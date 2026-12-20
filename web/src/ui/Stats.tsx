import type { DrillKind } from '../domain/drill';
import { useEffect, useRef, useState } from 'preact/hooks';
import { computeStats, datedYears, viewsInPeriod, visitsPerMonth, type AvgRow, type Period } from '../domain/stats';
import type { SandwichView, Shop } from '../domain/types';
import { areaList } from '../domain/areaList';
import { href } from './route';

const drillHref = (kind: DrillKind, value = '', period: Period = 'all') => href({ name: 'drill', kind, value, period });

/** Horizontal bars: one hue, value labelled at the bar end, scale fixed 0–10 so charts compare. Each row opens its sandwiches. */
function AvgBars({ title, rows, kind, period, max = 8, hint, expandable = false }: { title: string; rows: AvgRow[]; kind: DrillKind; period: Period; max?: number; hint?: string; expandable?: boolean }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, max);
  return (
    <section class="chart" data-testid={`chart-${title}`}>
      <h2>{title}{hint && <span class="muted small chart-hint"> · {hint}</span>}</h2>
      <ul class="hbars">
        {shown.map((r) => (
          <li key={r.label}>
            <a class="hbar-row" href={drillHref(kind, r.label, period)}
              title={`${r.label}: average ${r.avg.toFixed(1)} from ${r.count} sandwich${r.count === 1 ? '' : 'es'}`}>
              <span class="hbar-label">{r.label}</span>
              <span class="hbar-track"><span class="hbar" style={{ width: `${(r.avg / 10) * 100}%` }} /></span>
              <span class="hbar-value">{r.avg.toFixed(1)} <span class="muted">· {r.count}</span></span>
            </a>
          </li>
        ))}
      </ul>
      {rows.length > max && (expandable
        ? <button type="button" class="link-button small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>
        : <p class="muted small">+{rows.length - max} more</p>)}
    </section>
  );
}

function Tile({ num, label, to }: { num: string | number; label: string; to: string }) {
  return <a class="tile" href={to}><span class="tile-num">{num}</span><span class="muted">{label}</span></a>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const PERIOD_KEY = 'stats-period';

/** Visits per month: one bar per month, empty months shown as gaps so rises and dips read at a glance. */
function MonthBars({ months }: { months: { month: string; count: number }[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the most recent months; older ones are a swipe to the left.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [months.length]);
  if (!months.length) return null;
  const max = Math.max(1, ...months.map((m) => m.count));
  const total = months.reduce((n, m) => n + m.count, 0);
  const busiest = months.reduce((a, b) => (b.count > a.count ? b : a));
  const last = months[months.length - 1];
  const prev = months[months.length - 2];
  const change = prev ? last.count - prev.count : null;
  const labelAll = months.length <= 24; // past two years, numbers on every bar get crowded
  return (
    <section class="chart" data-testid="chart-months">
      <h2>Sandwiches per month</h2>
      <p class="muted small">
        {total} visit{total === 1 ? '' : 's'} · busiest {monthName(busiest.month)} ({busiest.count})
        {change != null && <> · {monthName(last.month)}: {last.count} ({change > 0 ? `up ${change}` : change < 0 ? `down ${-change}` : 'same'} vs {MONTHS[Number(prev!.month.slice(5, 7)) - 1]})</>}
      </p>
      <div class="mbars-scroll" ref={scroller}>
        <div class="mbars" style={{ minWidth: `${months.length * 16}px` }}>
          {months.map((m) => {
            const jan = m.month.endsWith('-01') || m === months[0];
            const label = `${monthName(m.month)}: ${m.count} visit${m.count === 1 ? '' : 's'}`;
            const Col = m.count ? 'a' : 'div';
            return (
              <Col class="mbar-col" key={m.month} title={label} {...(m.count ? { href: drillHref('month', m.month), 'aria-label': label } : {})}>
                <span class="vbar-value">{m.count > 0 && (labelAll || m === busiest) ? m.count : ''}</span>
                <span class={`vbar${m.count ? '' : ' vbar-zero'}`} style={{ height: `${(m.count / max) * 100}%` }} />
                <span class="mbar-label">{MONTHS[Number(m.month.slice(5, 7)) - 1][0]}</span>
                <span class="mbar-year">{jan ? m.month.slice(0, 4) : ''}</span>
              </Col>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Areas: near the top of Stats. Opens the area map, ranks areas by average score, and jumps to any one area. */
function AreasCard({ shops, rows, period }: { shops: Shop[]; rows: AvgRow[]; period: Period }) {
  const areas = areaList(shops, 'az');
  if (!areas.length) return null;
  const best = rows[0];
  return (
    <section class="chart areas-card" data-testid="areas-card">
      <h2 class="areas-card-head">Areas <a class="button areas-open" href={href({ name: 'areas' })} data-testid="open-area-map">Open area map →</a></h2>
      <p class="muted small">
        {areas.length} area{areas.length === 1 ? '' : 's'}
        {best && <> · best: <a href={drillHref('area', best.label, period)}>{best.label}</a> ({best.avg.toFixed(1)})</>}
      </p>
      <AvgBars title="By area" rows={rows} kind="area" period={period} max={8} hint="tap for its sandwiches" expandable />
      <h3 class="areas-jump-head">Jump to an area <span class="muted small">· on the map with your visits, want-to-trys and new spots</span></h3>
      <div class="chips areas-chips">
        {areas.map((a) => (
          <a key={a.name} class="chip" href={href({ name: 'areas', area: a.name })}
            title={`${a.visited} visited, ${a.wishlist} want to try`}>
            {a.name}
          </a>
        ))}
      </div>
    </section>
  );
}

export function Stats({ views: allViews, shops = [] }: { views: SandwichView[]; shops?: Shop[] }) {
  const years = datedYears(allViews);
  const [period, setPeriodState] = useState<Period>(() => {
    const saved = sessionStorage.getItem(PERIOD_KEY);
    return saved && (saved === 'all' || saved === 'last12' || years.includes(saved)) ? saved : 'all';
  });
  const setPeriod = (p: Period) => {
    sessionStorage.setItem(PERIOD_KEY, p);
    setPeriodState(p);
  };
  const views = viewsInPeriod(allViews, period);
  const s = computeStats(views);
  const months = visitsPerMonth(allViews, period);
  const maxYear = Math.max(1, ...s.visitsPerYear.map((y) => y.count));
  const undated = computeStats(allViews).visitsPerYear.find((y) => y.label === 'Undated')?.count ?? 0;
  const periods: [Period, string][] = [['all', 'All time'], ['last12', 'Last 12 months'], ...[...years].reverse().map((y): [Period, string] => [y, y])];
  return (
    <section class="page stats">
      <h1>Stats</h1>
      <div class="chips" role="toolbar" aria-label="Time period">
        {periods.map(([p, label]) => (
          <button type="button" key={p} class={`chip${p === period ? ' chip-on' : ''}`} aria-pressed={p === period} onClick={() => setPeriod(p)}>
            {label}
          </button>
        ))}
      </div>
      {period !== 'all' && undated > 0 && (
        <p class="muted small">{undated} undated visit{undated === 1 ? ' is' : 's are'} only counted in All time.</p>
      )}
      <div class="tiles">
        <Tile num={s.totals.sandwiches} label="sandwiches" to={drillHref('all', '', period)} />
        <Tile num={s.totals.shops} label="shops" to={drillHref('shops', '', period)} />
        <Tile num={s.totals.visits} label="visits" to={drillHref('visits', '', period)} />
        <Tile num={s.totals.avg != null ? s.totals.avg.toFixed(1) : '–'} label="avg score" to={drillHref('all', '', period)} />
      </div>
      <p class="muted small">Tap anything to see the sandwiches behind it. Averages use each sandwich's latest score. Bars run 0–10; the small number is how many sandwiches.</p>
      <AreasCard shops={shops} rows={s.byGeography} period={period} />
      <MonthBars months={months} />
      <AvgBars title="Top shops" rows={s.topShops} kind="shop" period={period} />
      <AvgBars title="Chain vs local" rows={s.chainVsLocal} kind="chain" period={period} />
      <AvgBars title="By bread" rows={s.byBread} kind="bread" period={period} />
      <AvgBars title="By meat" rows={s.byMeat} kind="meat" period={period} />
      {period === 'all' && <section class="chart" data-testid="chart-years">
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
      </section>}
    </section>
  );
}
