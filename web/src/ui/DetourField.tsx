import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fetchSuggestions, mergeSuggestions, savedSuggestions, type DetourSuggestion } from '../data/detourSearch';
import type { FoundPoint } from '../data/route';
import type { Shop } from '../domain/types';

/** Editing a label replaces the point with plain text, even if he later types the same name. */
export type TripInput = string | FoundPoint;

interface Props {
  field: 'from' | 'to';
  value: TripInput;
  onChange: (value: TripInput) => void;
  placeholder: string;
  shops: Shop[];
  children?: ComponentChildren;
}

function useSuggestions(query: string, shops: Shop[]) {
  // Reuse the last successful answer in this field only. Never write partial searches to storage.
  const [reply, setReply] = useState<{ query: string; results: DetourSuggestion[] }>();
  const [failed, setFailed] = useState('');
  const remote = reply?.query === query ? reply.results : undefined;
  const searching = query.length >= 3 && !remote;
  useEffect(() => {
    setFailed('');
    if (!searching) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await fetchSuggestions(query, request.signal);
        if (!request.signal.aborted) setReply({ query, results });
      } catch {
        if (!request.signal.aborted) setFailed(query);
      }
    }, 400);
    return () => { clearTimeout(timer); request.abort(); };
  }, [query, searching]);

  const pending = searching && failed !== query;
  const matches = useMemo(() => query.length >= 2
    ? mergeSuggestions(savedSuggestions(query, shops), remote ?? [], pending) : [], [query, shops, remote, pending]);
  const status = pending ? 'Searching…' : searching ? 'Place search unavailable. Try Go.'
    : remote && !matches.length ? 'No matches. Add a town or try Go.' : '';
  return { matches, status };
}

/** The two comboboxes own their requests and share only the list of saved shops. */
export function DetourField({ field, value, onChange, placeholder, shops, children }: Props) {
  const start = field === 'from';
  const label = start ? 'Start' : 'End';
  const id = 'detour-' + field;
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  const text = typeof value === 'string' ? value : value.name;
  const detail = typeof value === 'string' ? '' : value.detail;
  const query = open && typeof value === 'string' ? text.trim() : '';
  const { matches, status } = useSuggestions(query, shops);
  const expanded = matches.length > 0 || !!status;
  const index = matches.findIndex((place) => place.id === active);
  const current = index < 0 ? undefined : id + '-option-' + index;
  useLayoutEffect(() => {
    if (current) document.getElementById(current)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  // On phones the keyboard can cover the menu without changing the page's layout height.
  useLayoutEffect(() => {
    const form = input.current?.form;
    if (!form || !expanded) return;
    const view = window.visualViewport;
    const fit = () => {
      if (!form.offsetParent) return;
      const height = view?.height ?? window.innerHeight;
      const y = form.offsetParent.getBoundingClientRect().top + form.offsetTop - (view?.offsetTop ?? 0);
      const top = Math.max(8, Math.min(y, height - form.offsetHeight - 225));
      form.style.setProperty('--search-shift', (top - y) + 'px');
      form.style.setProperty('--search-room', Math.max(80, height - top - form.offsetHeight - 14) + 'px');
    };
    fit();
    // Location feedback can add a banner above the map after typing starts.
    const resize = new ResizeObserver(fit);
    resize.observe(document.body);
    resize.observe(form);
    if (form.offsetParent) resize.observe(form.offsetParent);
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    window.addEventListener('scroll', fit);
    return () => {
      resize.disconnect();
      form.style.removeProperty('--search-shift');
      form.style.removeProperty('--search-room');
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
      window.removeEventListener('scroll', fit);
    };
  }, [expanded]);

  const close = () => { setOpen(false); setActive(''); };
  const choose = ({ name, detail, lat, lng }: DetourSuggestion) => {
    onChange({ name, detail, lat, lng });
    close();
  };
  return (
    <div class="detour-row">
      <span class={`detour-key detour-key-${start ? 'a' : 'b'}`} aria-hidden="true" />
      <div class="detour-input">
        <input ref={input} type="text" role="combobox" aria-label={label} aria-autocomplete="list"
          aria-expanded={expanded} aria-controls={expanded ? id + '-list' : undefined} aria-activedescendant={current}
          aria-describedby={detail ? id + '-detail' : undefined} autoComplete="off" spellcheck={false}
          value={text} placeholder={placeholder} enterKeyHint="go" data-testid={id}
          onFocus={() => setOpen(true)} onBlur={close}
          onInput={(e) => { setActive(''); setOpen(true); onChange(e.currentTarget.value); }}
          onKeyDown={(e) => {
            if (e.isComposing) return;
            if (e.key === 'Escape' && expanded) {
              e.preventDefault();
              e.stopPropagation();
              close();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (typeof value !== 'string' || !text.trim()) return;
              e.preventDefault();
              setOpen(true);
              if (matches.length) {
                const next = e.key === 'ArrowDown' ? (index + 1) % matches.length : index <= 0 ? matches.length - 1 : index - 1;
                setActive(matches[next].id);
              }
            } else if (e.key === 'Enter' && index >= 0) {
              e.preventDefault();
              choose(matches[index]);
            }
          }} />
        {detail && <span class="detour-detail" id={id + '-detail'} title={detail}>{detail}</span>}
      </div>
      {text && <button class="detour-clear" type="button" aria-label={'Clear ' + label.toLowerCase()}
        onClick={() => { onChange(''); close(); input.current?.focus(); }}>×</button>}
      {children}
      {expanded && (
        <div class="detour-results" onMouseDown={(e) => e.preventDefault()}>
          <ul role="listbox" id={id + '-list'} aria-label={label + ' suggestions'} key={query}>
            {matches.map((place, i) => (
              <li key={place.id} id={id + '-option-' + i} role="option" aria-selected={i === index}
                onClick={() => { choose(place); input.current?.blur(); }}>
                <b>{place.name}</b>
                {place.source === 'saved' && <small>Saved</small>}
                {place.detail && <span>{place.detail}</span>}
              </li>
            ))}
          </ul>
          <div role="status" class={status ? 'detour-hint' : 'sr-only'}>{status || matches.length + ' suggestions'}</div>
          {query.length >= 3 && <div class="detour-attribution">Photon · © OpenStreetMap contributors</div>}
        </div>
      )}
    </div>
  );
}
