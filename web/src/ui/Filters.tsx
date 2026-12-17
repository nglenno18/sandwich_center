import { useState } from 'preact/hooks';
import { activeFilterCount, emptyFilters, type Filters, type GroupBy, type SortBy } from '../domain/logic';
import { PREPS, SHAPES } from '../domain/types';

export interface FilterOptions {
  bread: string[];
  meat: string[];
  geography: string[];
}

interface Props {
  filters: Filters;
  setFilters: (f: Filters) => void;
  options: FilterOptions;
  groupBy: GroupBy;
  setGroupBy: (g: GroupBy) => void;
  sortBy: SortBy;
  setSortBy: (s: SortBy) => void;
  onNearMe: () => void;
  locating: boolean;
  hasLocation: boolean;
  resultCount: number;
}

type Panel = 'bread' | 'meat' | 'shape' | 'prep' | 'geography' | 'chain' | 'score' | 'more' | null;

const LABELS: Record<Exclude<Panel, null>, string> = {
  bread: 'Bread', meat: 'Meat', shape: 'Shape', prep: 'Prep', geography: 'Area', chain: 'Chain / local', score: 'Score', more: 'More',
};

function toggle(list: string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function FilterBar(p: Props) {
  const [open, setOpen] = useState<Panel>(null);
  const f = p.filters;
  const count = (k: Exclude<Panel, null>): number => {
    if (k === 'score') return f.minScore != null || f.maxScore != null ? 1 : 0;
    if (k === 'more') return (f.homemade !== 'exclude' ? 1 : 0) + (f.showWishlist ? 0 : 1);
    return (f[k] as string[]).length;
  };
  const multi = (key: 'bread' | 'meat' | 'shape' | 'prep' | 'geography' | 'chain', values: readonly string[], labels?: Record<string, string>) => (
    <div class="options" role="group" aria-label={LABELS[key]}>
      {values.map((v) => (
        <label class="option" key={v}>
          <input type="checkbox" checked={(f[key] as string[]).includes(v)}
            onChange={() => p.setFilters({ ...f, [key]: toggle(f[key] as string[], v) })} />
          {labels?.[v] ?? v}
        </label>
      ))}
    </div>
  );

  return (
    <div class="filterbar">
      <div class="filter-row">
        <input class="search" type="search" placeholder="Search sandwiches, shops, notes" value={f.text}
          onInput={(e) => p.setFilters({ ...f, text: (e.target as HTMLInputElement).value })} aria-label="Search" />
      </div>
      <div class="chips" role="toolbar" aria-label="Filters">
        {(Object.keys(LABELS) as Exclude<Panel, null>[]).map((k) => (
          <button type="button" key={k} class={`chip${count(k) ? ' chip-on' : ''}${open === k ? ' chip-open' : ''}`}
            aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
            {LABELS[k]}{count(k) ? ` · ${count(k)}` : ''}
          </button>
        ))}
        {activeFilterCount(f) > 0 && (
          <button type="button" class="chip chip-clear" onClick={() => p.setFilters(emptyFilters())}>Clear</button>
        )}
      </div>
      {open && (
        <div class="panel" data-testid={`panel-${open}`}>
          {open === 'bread' && multi('bread', p.options.bread)}
          {open === 'meat' && multi('meat', p.options.meat)}
          {open === 'shape' && multi('shape', SHAPES)}
          {open === 'prep' && multi('prep', PREPS)}
          {open === 'geography' && multi('geography', p.options.geography)}
          {open === 'chain' && multi('chain', ['local', 'chain'], { local: 'Local', chain: 'Chain' })}
          {open === 'score' && (
            <div class="options">
              <label class="option">Min
                <select value={f.minScore ?? ''} onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  p.setFilters({ ...f, minScore: v ? Number(v) : null });
                }}>
                  <option value="">Any</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <label class="option">Max
                <select value={f.maxScore ?? ''} onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  p.setFilters({ ...f, maxScore: v ? Number(v) : null });
                }}>
                  <option value="">Any</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          )}
          {open === 'more' && (
            <div class="options">
              <label class="option">Homemade
                <select value={f.homemade} onChange={(e) => p.setFilters({ ...f, homemade: (e.target as HTMLSelectElement).value as Filters['homemade'] })}>
                  <option value="exclude">Hide</option>
                  <option value="include">Show</option>
                  <option value="only">Only homemade</option>
                </select>
              </label>
              <label class="option">
                <input type="checkbox" checked={f.showWishlist} onChange={() => p.setFilters({ ...f, showWishlist: !f.showWishlist })} />
                Show wishlist pins
              </label>
            </div>
          )}
          <button type="button" class="link" onClick={() => setOpen(null)}>Done</button>
        </div>
      )}
      <div class="list-controls">
        <span class="count" aria-live="polite">{p.resultCount} sandwich{p.resultCount === 1 ? '' : 'es'}</span>
        <label class={`pill-select${p.groupBy !== 'none' ? ' pill-select-on' : ''}`}><span>Group</span>
          <select value={p.groupBy} onChange={(e) => p.setGroupBy((e.target as HTMLSelectElement).value as GroupBy)} aria-label="Group by">
            <option value="none">None</option>
            <option value="bread">Bread</option>
            <option value="meat">Meat</option>
            <option value="geography">Area</option>
            <option value="chain">Chain / local</option>
            <option value="shop">Shop</option>
          </select>
        </label>
        <label class="pill-select pill-select-on"><span>Sort</span>
          <select value={p.sortBy} onChange={(e) => {
            const v = (e.target as HTMLSelectElement).value as SortBy;
            if (v === 'distance' && !p.hasLocation) p.onNearMe();
            p.setSortBy(v);
          }} aria-label="Sort by">
            <option value="score">Score</option>
            <option value="date">Date</option>
            <option value="distance">Near me</option>
            <option value="name">Name</option>
          </select>
        </label>
        <button type="button" class={`chip chip-near${p.sortBy === 'score' && p.groupBy === 'none' ? ' chip-on' : ''}`} data-testid="rank-chip"
          onClick={() => { p.setSortBy('score'); p.setGroupBy('none'); }}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.2M17 6h2.5a2.5 2.5 0 0 1-2.6 3.2" />
          </svg>
          Rank
        </button>
        <button type="button" class={`chip chip-near${p.sortBy === 'distance' ? ' chip-on' : ''}`} onClick={p.onNearMe} disabled={p.locating}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" />
          </svg>
          {p.locating ? 'Locating…' : 'Near me'}
        </button>
      </div>
    </div>
  );
}
