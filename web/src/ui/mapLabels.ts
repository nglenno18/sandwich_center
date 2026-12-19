import L from 'leaflet';

/**
 * Where a label sits next to its pin. Right first: it reads best and matches how labels have always looked.
 * The corner spots (right-up and so on) keep a label touching its pin when the four sides are taken.
 */
export type Side = 'right' | 'left' | 'right-up' | 'right-down' | 'left-up' | 'left-down' | 'top' | 'bottom';
const SIDES: Side[] = ['right', 'left', 'right-up', 'right-down', 'left-up', 'left-down', 'top', 'bottom'];
/** Space between a pin's edge and its label. */
const GAP = 4;

export interface LabelBox {
  x: number; y: number; // the pin's center, in map pixels
  r: number; // the pin's radius
  w: number; h: number; // the label's size
  keep?: boolean; // the selected pin: its label always shows, even over others
}
interface Rect { x0: number; y0: number; x1: number; y1: number }

const hits = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The Leaflet direction and offset (from the pin's center) that put a label on a side. */
export function sideOffset(side: Side, r: number, h: number): { direction: 'right' | 'left' | 'top' | 'bottom'; offset: L.PointTuple } {
  const d = r + GAP;
  const c = Math.round(r * 0.7); // a corner of the pin, roughly
  const up = -(c + h / 2), down = c + h / 2;
  switch (side) {
    case 'right': return { direction: 'right', offset: [d, 0] };
    case 'left': return { direction: 'left', offset: [-d, 0] };
    case 'right-up': return { direction: 'right', offset: [c, up] };
    case 'right-down': return { direction: 'right', offset: [c, down] };
    case 'left-up': return { direction: 'left', offset: [-c, up] };
    case 'left-down': return { direction: 'left', offset: [-c, down] };
    case 'top': return { direction: 'top', offset: [0, -d] };
    case 'bottom': return { direction: 'bottom', offset: [0, d] };
  }
}

export function labelRect(b: LabelBox, side: Side): Rect {
  const { direction, offset: [dx, dy] } = sideOffset(side, b.r, b.h);
  const x = b.x + dx, y = b.y + dy;
  switch (direction) {
    case 'right': return { x0: x, y0: y - b.h / 2, x1: x + b.w, y1: y + b.h / 2 };
    case 'left': return { x0: x - b.w, y0: y - b.h / 2, x1: x, y1: y + b.h / 2 };
    case 'top': return { x0: x - b.w / 2, y0: y - b.h, x1: x + b.w / 2, y1: y };
    case 'bottom': return { x0: x - b.w / 2, y0: y, x1: x + b.w / 2, y1: y + b.h };
  }
}

/**
 * Picks a side for each label, in the order given (most important first): the first side that clears every label
 * already placed, every other pin and the map's edges. A label with no clear side is hidden (null) rather than drawn
 * over another, except a kept one, which takes its best side anyway.
 */
export function placeLabels(boxes: LabelBox[], size: { w: number; h: number }): (Side | null)[] {
  const pins: Rect[] = boxes.map((b) => ({ x0: b.x - b.r, y0: b.y - b.r, x1: b.x + b.r, y1: b.y + b.r }));
  const placed: Rect[] = [];
  return boxes.map((b, i) => {
    let fallback: Side | null = null;
    for (const side of SIDES) {
      const r = labelRect(b, side);
      if (placed.some((p) => hits(r, p)) || pins.some((p, j) => j !== i && hits(r, p))) continue;
      if (r.x0 < 0 || r.y0 < 0 || r.x1 > size.w || r.y1 > size.h) { fallback ??= side; continue; } // fits, but runs off the map
      placed.push(r);
      return side;
    }
    // Off the edge beats hidden: half a label still says which pin it is.
    const side = fallback ?? (b.keep ? 'right' : null);
    if (side) placed.push(labelRect(b, side));
    return side;
  });
}

/** A pin whose permanent tooltip is a name label. Higher priority gets its pick of sides first. */
export interface Labeled { marker: L.Marker | L.CircleMarker; r: number; priority: number; keep?: boolean }

/** Moves each shown label to a side where it doesn't overlap, and hides the ones that can't fit. */
export function declutter(m: L.Map, items: Labeled[]) {
  const size = m.getSize();
  const view = m.getBounds().pad(0.2);
  const live = items
    .filter((it) => view.contains(it.marker.getLatLng()))
    .map((it) => ({ it, tip: it.marker.getTooltip(), el: it.marker.getTooltip()?.getElement() }))
    .filter((x): x is { it: Labeled; tip: L.Tooltip; el: HTMLElement } => !!x.tip && !!x.el && x.el.offsetWidth > 0)
    .sort((a, b) => Number(!!b.it.keep) - Number(!!a.it.keep) || b.it.priority - a.it.priority);
  const boxes = live.map(({ it, el }) => {
    const p = m.latLngToContainerPoint(it.marker.getLatLng());
    return { x: p.x, y: p.y, r: it.r, w: el.offsetWidth, h: el.offsetHeight, keep: it.keep };
  });
  placeLabels(boxes, { w: size.x, h: size.y }).forEach((side, i) => {
    const { it, tip, el } = live[i];
    el.style.visibility = side ? '' : 'hidden';
    if (!side) return;
    const { direction, offset } = sideOffset(side, it.r, el.offsetHeight);
    const o = tip.options as L.TooltipOptions;
    const was = o.offset as L.PointTuple | undefined;
    if (o.direction === direction && was?.[0] === offset[0] && was?.[1] === offset[1]) return;
    o.direction = direction;
    o.offset = offset;
    tip.update();
  });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Pin labels stay short so they fit on a phone. */
export function shortName(name: string, max = 18): string {
  return name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;
}

/**
 * A pin's label: its short name and a rating. His own best score is solid; Claude's projected rating, for places
 * he hasn't scored, is dotted, like the projected-rating badges in the lists.
 */
export function labelHtml(name: string, rating: { score: number; projected?: boolean } | null): string {
  const n = esc(shortName(name));
  if (!rating) return n;
  return rating.projected
    ? `${n} <i class="pin-guess" title="Projected rating">${rating.score.toFixed(1)}</i>`
    : `${n} <b>${rating.score}</b>`;
}
