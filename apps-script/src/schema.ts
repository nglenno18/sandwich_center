/** Sheet tab layouts. Row 1 of each tab holds these headers; columns are found by header name. */
export const TABS = {
  Shops: ['shop_id', 'name', 'status', 'address', 'lat', 'lng', 'geography', 'area_type', 'chain', 'chain_override',
    'location_confirmed', 'wishlist_note', 'place_photos'],
  Sandwiches: ['sandwich_id', 'shop_id', 'name', 'homemade', 'description', 'shape', 'prep', 'bread', 'meat',
    'compare_to', 'compare_text', 'rank', 'custom'],
  Visits: ['visit_id', 'sandwich_id', 'date', 'date_quality', 'overall', 'bread_score', 'fillings_score', 'value_score',
    'score_status', 'mods', 'notes', 'price', 'photo_id', 'source_order', 'original_overall'],
  Lists: ['bread', 'meat'],
  /** One row per sandwich per day its score or place in the list changed: that day's end score and place. */
  History: ['entry_id', 'date', 'sandwich_id', 'score', 'place'],
  /** Shops flagged as chains, left out of New mode. The owner's flags count at once; anyone else's wait for him. */
  Chains: ['chain_id', 'name', 'status', 'flagged_by', 'flagged_at'],
} as const;

export type TabName = keyof typeof TABS;

export const ID_COLUMN: Record<Exclude<TabName, 'Lists'>, string> = {
  Shops: 'shop_id',
  Sandwiches: 'sandwich_id',
  Visits: 'visit_id',
  History: 'entry_id',
  Chains: 'chain_id',
};

/** Columns stored as plain text so Sheets doesn't turn them into dates or numbers. */
export const TEXT_COLUMNS = ['date', 'shop_id', 'sandwich_id', 'visit_id', 'photo_id', 'compare_to', 'place_photos', 'entry_id', 'chain_id', 'flagged_at'];
