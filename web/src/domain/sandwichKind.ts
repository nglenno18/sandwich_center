/**
 * Menu item or build-your-own. A menu item ("Italian Beef") is one shared listing at a shop. A
 * build-your-own ("Turkey Sandwich") is the logger's own, so it never links by name to another one.
 */

/** Words that only say what kind of thing it is, not which one. */
const FILLER = new Set([
  'sandwich', 'sandwiches', 'sando', 'sub', 'subs', 'hoagie', 'hero', 'grinder', 'wrap', 'panini', 'melt', 'roll', 'bun',
  'on', 'with', 'and', 'n', '&', '+', 'the', 'a', 'of', 'w', 'w/', 'plain', 'my', 'own', 'custom', 'build', 'regular',
  'hot', 'cold', 'toasted', 'grilled', 'small', 'large', 'half', 'whole', 'footlong', 'six', 'inch', '6"', '12"',
]);

/** Plain ingredient words: a name made only of these (and filler) doesn't name a menu item. */
const INGREDIENTS = [
  'turkey', 'ham', 'chicken', 'roast beef', 'beef', 'tuna', 'egg', 'egg salad', 'chicken salad', 'tuna salad', 'salami',
  'bologna', 'pastrami', 'corned beef', 'meatball', 'sausage', 'bacon', 'pork', 'steak', 'veggie', 'vegetable', 'cheese',
  'american', 'swiss', 'cheddar', 'provolone', 'mozzarella', 'pepper jack', 'lettuce', 'tomato', 'onion', 'mayo', 'mustard',
  'avocado', 'pickle', 'pickles', 'peppers', 'pb', 'pb&j', 'peanut butter', 'jelly', 'blt', 'club', 'deli', 'cold cut',
  'cold cuts', 'white', 'wheat', 'rye', 'sourdough', 'italian bread', 'french bread', 'hoagie roll', 'bread', 'toast',
];

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9&+/"\s]/g, ' ').split(/\s+/).filter(Boolean);

/**
 * True when a sandwich name only lists plain ingredients, like "Turkey Sandwich" or "Ham and cheese
 * on rye", so it's likely a build-your-own rather than a named menu item. `extra` adds known meats
 * and breads from the app's own lists.
 */
export function looksGeneric(name: string, extra: string[] = []): boolean {
  const all = [...INGREDIENTS, ...extra.map((x) => x.toLowerCase().trim()).filter(Boolean)];
  // Longest first, so "roast beef" is taken before "beef".
  const phrases = [...new Set(all)].map(words).sort((a, b) => b.length - a.length);
  const w = words(name);
  let found = false;
  for (let i = 0; i < w.length;) {
    if (FILLER.has(w[i])) { i++; continue; }
    const hit = phrases.find((p) => p.length > 0 && p.every((x, j) => w[i + j] === x));
    if (!hit) return false;
    found = true;
    i += hit.length;
  }
  return found;
}
