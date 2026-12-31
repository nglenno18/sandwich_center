// Venue-based planning ranges only. Never infer service from a menu item.
type Place = { venue?: string };
function profile(place?: Place): [string, number, number] | undefined {
  const v = place?.venue;
  if (!v) return;
  if (['bar', 'pub', 'bar_and_grill', 'sports_bar', 'gastropub', 'wine_bar'].includes(v)) return ['Bar / pub', 15, 30];
  if (['fast_food', 'fast_food_restaurant'].includes(v)) return ['Counter service', 5, 15];
  if (v === 'restaurant' || v.endsWith('_restaurant') || v === 'diner') return ['Restaurant', 15, 30];
  if (v === 'sandwich_shop') return ['Sandwich shop', 5, 10];
  if (v === 'deli') return ['Deli', 5, 10];
}
export function longerWait(place?: Place) {
  return (profile(place)?.[1] ?? 0) >= 15;
}
export function pickupEnd(place?: Place, detour = 0) {
  return detour + (profile(place)?.[2] ?? Infinity);
}
export function quickPickup(place?: Place) {
  return pickupEnd(place) <= 10;
}
export function pickup(place?: Place, detour?: number) {
  const range = profile(place);
  if (!range) return { quick: false, style: 'pickup', text: 'Pickup time unknown' };
  const [label, low, high] = range;
  const quick = high <= 10;
  const slow = low >= 15;
  const total = detour == null ? '' : ` · +${detour + low}–${detour + high} min total`;
  return {
    quick,
    style: 'pickup' + (slow ? ' pickup-warn' : quick ? ' pickup-fast' : ''),
    text: label + (slow ? ' · Longer wait possible' : quick ? ' · Quick pickup likely' : '')
      + ` · Est. ${low}–${high} min pickup` + total,
  };
}
