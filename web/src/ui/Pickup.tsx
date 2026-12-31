import { pickup } from '../domain/pickup';
import type { OtherShop } from '../domain/area';

export function Pickup({ place, minutes }: { place?: OtherShop; minutes?: number }) {
  const info = pickup(place, minutes);
  return <span class={info.style}>{info.text}</span>;
}
export function pickupNode(place: OtherShop, minutes?: number) {
  const info = pickup(place, minutes);
  const node = document.createElement('div');
  node.className = info.style;
  node.textContent = info.text;
  return node;
}
export function QuickFilter({ active, toggle }: { active: boolean; toggle: () => void }) {
  return <div class="pickup-filter">
    <button type="button" aria-pressed={active} onClick={toggle}>{active ? '✓ ' : ''}Quick pickup</button>
    <small>{active ? 'Est. ≤10 min pickup · Tap again to clear' : 'Estimates by venue type, not live'}</small>
  </div>;
}
