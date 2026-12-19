import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Group } from '../domain/logic';
import { shopDistance } from '../domain/logic';
import type { LatLng, SandwichView } from '../domain/types';
import { formatDate, formatKm, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';
import { saveNavContext } from '../data/navContext';

export function Card({ v, me, highlighted, ranks }: { v: SandwichView; me: LatLng | null; highlighted: boolean; ranks?: Map<string, number> }) {
  const s = v.sandwich;
  const photo = [...v.visits].reverse().find((x) => x.photo_id)?.photo_id ?? '';
  const km = shopDistance(v.shop, me);
  const tags = [s.custom && !s.homemade ? 'Built my own' : '', s.bread, s.meat, s.shape, s.prep].filter(Boolean);
  return (
    <a class={`card${highlighted ? ' card-highlight' : ''}`} href={href({ name: 'sandwich', id: s.sandwich_id })}
      data-shop={v.shop?.shop_id ?? ''} data-testid="card">
      <div class="card-photo">
        {photo ? <img src={photoUrl(photo, 400)} alt={s.name} loading="lazy" /> : <div class="no-photo" aria-hidden="true">🥪</div>}
      </div>
      <div class="card-body">
        <div class="card-top">
          <div>
            <div class="card-title">{s.homemade ? 'Homemade' : v.shop?.name}</div>
            <div class="card-sandwich">{s.name}</div>
            <div class="card-shop">{[v.shop?.geography, km != null ? formatKm(km) : ''].filter(Boolean).join(' · ')}</div>
          </div>
          <div class="card-score">
            {ranks?.has(s.sandwich_id) && (
              <span class="shop-item-rank" data-testid="card-rank" title={`#${ranks.get(s.sandwich_id)} of ${ranks.size} in your ranking`}>
                #{ranks.get(s.sandwich_id)}<small>of {ranks.size}</small>
              </span>
            )}
            <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} />
          </div>
        </div>
        <div class="tags">{tags.map((t) => <span class={`tag${t === 'Built my own' ? ' tag-custom' : ''}`} key={t}>{t}</span>)}</div>
        <div class="card-meta">{formatDate(v.date)}{v.visits.length > 1 ? ` · ${v.visits.length} visits` : ''}{v.shop?.chain === 'chain' ? ' · Chain' : ''}</div>
      </div>
    </a>
  );
}

export interface Reorder {
  /** He dropped `id` just before `beforeId`, or after `afterId` at the end of the list. */
  onMove: (id: string, target: { beforeId?: string; afterId?: string }) => void;
  note: string;
  /** Cards moved this session: list position before and after (1 = top). */
  moves: Map<string, { from: number; to: number }>;
}

interface Drag { id: string; pointer: number; startY: number; dy: number; target: number }

/** Edge of the list (px) where dragging scrolls it. */
const EDGE = 64;

function scroller(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

function MoveBadge({ from, to }: { from: number; to: number }) {
  const up = from > to;
  return (
    <span class={`move-badge ${up ? 'move-up' : 'move-down'}`} data-testid="move-badge" title={`Was #${from}, now #${to}`}>
      #{from} → #{to} <strong>{up ? '▲' : '▼'}{Math.abs(from - to)}</strong>
    </span>
  );
}

/** The score list, which he can put in his own order by dragging each card's handle (owner, score sort only). */
function RankList({ items, me, selectedShop, reorder }: { items: SandwichView[]; me: LatLng | null; selectedShop: string | null; reorder: Reorder }) {
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  // Where a card dropped at pointer y would land: before the first other card whose middle is below it.
  const targetAt = (y: number, id: string) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-rank-id]') ?? [])];
    let i = 0;
    for (const r of rows) {
      if (r.dataset.rankId === id) continue;
      const b = r.getBoundingClientRect();
      if (y < b.top + b.height / 2) return i;
      i++;
    }
    return i;
  };

  // Layout effect: the listeners must be on before the next pointer event, or a quick flick could be missed.
  useLayoutEffect(() => {
    if (!drag) return;
    let raf = 0;
    let lastY = drag.startY;
    const box = list.current ? scroller(list.current) : null;
    const tick = () => {
      const d = dragRef.current;
      if (!d || !box) return;
      const top = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
      const bottom = box === document.scrollingElement ? window.innerHeight : box.getBoundingClientRect().bottom;
      const step = lastY < top + EDGE ? -12 : lastY > bottom - EDGE ? 12 : 0;
      if (step) {
        box.scrollTop += step;
        set({ ...d, startY: d.startY - step, dy: lastY - (d.startY - step), target: targetAt(lastY, d.id) });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointer) return;
      e.preventDefault();
      lastY = e.clientY;
      set({ ...d, dy: e.clientY - d.startY, target: targetAt(e.clientY, d.id) });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointer) return;
      set(null);
      const others = items.filter((v) => v.sandwich.sandwich_id !== d.id);
      const from = items.findIndex((v) => v.sandwich.sandwich_id === d.id);
      if (e.type === 'pointercancel' || d.target === from) return;
      const before = others[d.target];
      reorder.onMove(d.id, before ? { beforeId: before.sandwich.sandwich_id } : { afterId: others[others.length - 1]?.sandwich.sandwich_id });
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [drag?.id]); // eslint-disable-line

  const start = (e: PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const from = items.findIndex((v) => v.sandwich.sandwich_id === id);
    set({ id, pointer: e.pointerId, startY: e.clientY, dy: 0, target: from });
  };
  const nudge = (e: KeyboardEvent, i: number) => {
    const id = items[i].sandwich.sandwich_id;
    if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); reorder.onMove(id, { beforeId: items[i - 1].sandwich.sandwich_id }); }
    if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); reorder.onMove(id, { afterId: items[i + 1].sandwich.sandwich_id }); }
  };

  // While dragging, the other cards show a gap where it will land.
  const others = drag ? items.filter((v) => v.sandwich.sandwich_id !== drag.id) : [];
  const gapBefore = drag ? others[drag.target]?.sandwich.sandwich_id ?? '' : '';
  return (
    <div class={`cards rank-list${drag ? ' rank-dragging' : ''}`} ref={list}>
      <p class="rank-hint" data-testid="rank-hint">
        Drag <span aria-hidden="true">⠿</span> to rank them. Next to a different score, you pick its score.
      </p>
      {reorder.note && <p class="rank-note" role="status">{reorder.note}</p>}
      {items.map((v, i) => {
        const id = v.sandwich.sandwich_id;
        const dragging = drag?.id === id;
        return (
          <div key={id} data-rank-id={id} data-testid="rank-row"
            class={`rank-row${dragging ? ' rank-row-drag' : ''}${gapBefore === id ? ' rank-gap' : ''}${drag && !dragging && !gapBefore && i === items.length - 1 ? ' rank-gap-end' : ''}`}
            style={dragging ? { transform: `translateY(${drag.dy}px)` } : undefined}>
            <button type="button" class="rank-handle" aria-label={`Move ${v.shop?.name ?? 'Homemade'} ${v.sandwich.name} (arrow keys)`}
              onPointerDown={(e) => start(e as unknown as PointerEvent, id)} onKeyDown={(e) => nudge(e as unknown as KeyboardEvent, i)}
              data-testid="rank-handle">⠿</button>
            <Card v={v} me={me} highlighted={v.shop?.shop_id === selectedShop} />
            {reorder.moves.has(id) && <MoveBadge {...reorder.moves.get(id)!} />}
          </div>
        );
      })}
    </div>
  );
}

/**
 * `context`: what this list is ("Your ranking", a shop's name), shown on the sandwich page with ← → to step through it.
 * `ranks`: each sandwich's place in his overall ranking, shown beside its score.
 */
export function CardList({ groups, me, selectedShop, reorder, context = 'This list', ranks }: {
  groups: Group[]; me: LatLng | null; selectedShop: string | null; reorder?: Reorder; context?: string; ranks?: Map<string, number>;
}) {
  if (!groups.length || groups.every((g) => !g.items.length)) {
    return <p class="empty">No sandwiches match these filters.</p>;
  }
  // Opening a sandwich remembers this list, in the order shown, for the arrows on its page.
  const remember = (e: MouseEvent) => {
    if (!(e.target as Element).closest?.('a.card')) return;
    saveNavContext({ label: context, back: location.hash || '#/', ids: groups.flatMap((g) => g.items.map((v) => v.sandwich.sandwich_id)) });
  };
  return <div class="card-list-wrap" onClickCapture={remember}>{reorder && groups.length === 1
    ? <RankList items={groups[0].items} me={me} selectedShop={selectedShop} reorder={reorder} />
    : <PlainList groups={groups} me={me} selectedShop={selectedShop} ranks={ranks} />}</div>;
}

function PlainList({ groups, me, selectedShop, ranks }: { groups: Group[]; me: LatLng | null; selectedShop: string | null; ranks?: Map<string, number> }) {
  return (
    <div class="cards">
      {groups.map((g) => (
        <section key={g.label} class="group">
          {groups.length > 1 && <h2 class="group-title">{g.label} <span class="muted">{g.items.length}</span></h2>}
          {g.items.map((v) => <Card key={v.sandwich.sandwich_id} v={v} me={me} highlighted={v.shop?.shop_id === selectedShop} ranks={ranks} />)}
        </section>
      ))}
    </div>
  );
}
