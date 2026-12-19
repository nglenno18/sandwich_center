export const SHAPES = ['Sub / roll', 'Sliced bread', 'Focaccia / flatbread square', 'Wrap / other'] as const;
export const PREPS = ['Cold', 'Toasted', 'Pressed (panini)', 'Hot / melted'] as const;
export const DEFAULT_BREADS = [
  'Baguette', 'French roll/loaf', 'Hoagie', 'Sourdough', 'Ciabatta', 'Focaccia', 'Schiacciata', 'Italian loaf', 'Wheat', 'Other',
];
export const DEFAULT_MEATS = ['Turkey', 'Ham', 'Chicken', 'Italian cold cuts', 'Roast beef', 'Other'];

export type Shape = (typeof SHAPES)[number];
export type Prep = (typeof PREPS)[number];

export interface Shop {
  shop_id: string;
  name: string;
  status: 'visited' | 'wishlist';
  address: string;
  lat: number | null;
  lng: number | null;
  geography: string;
  area_type: 'chicago' | 'suburb' | '';
  chain: 'chain' | 'local';
  chain_override: boolean;
  location_confirmed: boolean;
  wishlist_note: string;
  /** Storefront photos from Google, copied to Drive; [] = looked up and none found; undefined = not looked up yet. */
  place_photos?: PlacePhoto[];
}

export interface PlacePhoto {
  id: string; // Drive file ID
  by: string; // photographer, as Google requires it shown
  by_uri: string;
}

export interface Sandwich {
  sandwich_id: string;
  shop_id: string;
  name: string;
  homemade: boolean;
  /** A build-your-own sandwich: it is his own, never shared as a menu item, and never auto-linked by name. */
  custom?: boolean;
  description: string;
  shape: Shape | '';
  prep: Prep | '';
  bread: string;
  meat: string;
  compare_to: string[];
  compare_text: string;
  /** His own place for it in the score list (1 = top), set by dragging; null = placed by score. */
  rank?: number | null;
}

export interface Visit {
  visit_id: string;
  sandwich_id: string;
  date: string | null; // YYYY-MM-DD
  date_quality: 'exact' | 'unknown';
  overall: number | null; // 1-10
  bread_score: number | null; // 1-5
  fillings_score: number | null;
  value_score: number | null;
  score_status: 'draft' | 'confirmed';
  mods: string;
  notes: string;
  price: number | null;
  photo_id: string;
  source_order: number | null;
}

export interface Lists {
  bread: string[];
  meat: string[];
}

export interface Dataset {
  shops: Shop[];
  sandwiches: Sandwich[];
  visits: Visit[];
  lists: Lists;
}

/** A sandwich joined with its shop and visits, the unit shown as a card. */
export interface SandwichView {
  sandwich: Sandwich;
  shop: Shop | null;
  visits: Visit[]; // sorted oldest first, undated last in doc order
  latest: Visit | null;
  score: number | null; // latest overall score
  date: string | null; // latest known date
}

export interface LatLng {
  lat: number;
  lng: number;
}
