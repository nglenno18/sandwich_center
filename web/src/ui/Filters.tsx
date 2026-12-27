import { useLayoutEffect, useRef, useState } from 'preact/hooks';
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

const sorts: Record<SortBy, string> = { score: 'Score', date: 'Date', distance: 'Near me', name: 'Name' };
const groups: Record<GroupBy, string> = {
  none: 'None', bread: 'Bread', meat: 'Meat', geography: 'Area', chain: 'Chain / local', shop: 'Shop',
};

function ListTools(p: Props & { searching: boolean; onToggleSearch: () => void }) {
  const { searching, onToggleSearch } = p;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const query = p.filters.text;
  const ranked = p.sortBy === 'score' && p.groupBy === 'none';
  const closeSearch = () => {
    onToggleSearch();
    trigger.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (searching) input.current?.focus();
  }, [searching]);

  return (
    <>
      <div class="list-tools" role="group" aria-label="Sandwich list controls">
        <button type="button" ref={trigger} aria-label="Search" aria-controls="sandwich-search" aria-expanded={searching}
          aria-describedby={query && !searching ? 'active-query' : undefined}
          class={searching || query ? 'chip-on' : ''} onClick={onToggleSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" /></svg>
          {query && !searching ? <span id="active-query" class="tool-value" title={query}>{query}</span> : 'Search'}
        </button>
        <button type="button" data-testid="rank-chip" aria-pressed={ranked} class={ranked ? 'chip-on' : ''}
          onClick={() => { p.setSortBy('score'); p.setGroupBy('none'); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H3a5 5 0 0 0 5 6m9-6h4a5 5 0 0 1-5 6" />
          </svg>
          Rank
        </button>
        <button type="button" aria-pressed={p.sortBy === 'distance'} class={p.sortBy === 'distance' ? 'chip-on' : ''}
          onClick={p.onNearMe} disabled={p.locating}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 22s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="10" r="2.5" />
          </svg>
          {p.locating ? 'Locating…' : 'Near me'}
        </button>
        <label class={p.sortBy !== 'score' ? 'chip-on' : ''}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 11h10M4 17h5M18 11v10m-3-3 3 3 3-3" /></svg>
          <span class="tool-value">{p.sortBy === 'score' || p.sortBy === 'distance' ? 'Sort' : sorts[p.sortBy]}</span>
          <select value={p.sortBy} aria-label="Sort by" onChange={(e) => {
            const v = e.currentTarget.value as SortBy;
            if (v === 'distance' && !p.hasLocation) p.onNearMe();
            p.setSortBy(v);
          }}>
            {Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label class={p.groupBy !== 'none' ? 'chip-on' : ''}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
          <span class="tool-value">{p.groupBy === 'none' ? 'Group' : p.groupBy === 'chain' ? 'Chain' : groups[p.groupBy]}</span>
          <select value={p.groupBy} aria-label="Group by" onChange={(e) => p.setGroupBy(e.currentTarget.value as GroupBy)}>
            {Object.entries(groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <div id="sandwich-search" hidden={!searching}>
        <input ref={input} class="search" type="search" enterKeyHint="search" placeholder="Search sandwiches, shops, notes"
          value={query} aria-label="Search sandwiches" onInput={(e) => p.setFilters({ ...p.filters, text: e.currentTarget.value })}
          onKeyDown={(e) => {
            if (e.isComposing || (e.key !== 'Escape' && e.key !== 'Enter')) return;
            e.preventDefault();
            e.stopPropagation();
            closeSearch();
          }} />
        <button type="button" class="link" onClick={closeSearch}>Done</button>
      </div>
    </>
  );
}

export function FilterBar(p: Props) {
  const anchor = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  // Watch the original list position, since the sticky toolbar stops moving at the top.
  useLayoutEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setPinned(entry.boundingClientRect.top < 1);
    }, { rootMargin: '-1px 0px 100% 0px' });
    observer.observe(anchor.current!);
    return () => observer.disconnect();
  }, []);
  const [open, setOpen] = useState<Panel | 'search'>(null);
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
    <>
      <div ref={anchor} aria-hidden="true" />
      <div class="filterbar" data-pinned={pinned}>
        <div class="filter-strip">
          <div class="chips" role="toolbar" aria-label="Filters">
            {(Object.keys(LABELS) as Exclude<Panel, null>[]).map((k) => (
              <button type="button" key={k} class={`chip${count(k) ? ' chip-on' : ''}${open === k ? ' chip-open' : ''}`}
                aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                {LABELS[k]}{count(k) ? ` · ${count(k)}` : ''}
              </button>
            ))}
          </div>
          {activeFilterCount(f) > 0 && (
            <button type="button" class="link clear-filters" onClick={() => p.setFilters(emptyFilters())}>Clear</button>
          )}
          <span class="result-count" aria-live="polite" aria-atomic="true">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
              <path d="M2 4h.5M6 4h8M2 8h.5M6 8h8M2 12h.5M6 12h8" />
            </svg>
            {p.resultCount}<span class="visually-hidden"> sandwich{p.resultCount === 1 ? '' : 'es'}</span>
          </span>
        </div>
        <ListTools {...p} searching={open === 'search'} onToggleSearch={() => setOpen(open === 'search' ? null : 'search')} />
        {open && open !== 'search' && (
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
      </div>
    </>
  );
}
