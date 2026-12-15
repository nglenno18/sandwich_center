import type { Dataset, Sandwich, Shop, Visit } from './types';

export function shop(p: Partial<Shop> & { shop_id: string }): Shop {
  return {
    name: p.shop_id, status: 'visited', address: '', lat: 41.88, lng: -87.63, geography: 'West Loop',
    area_type: 'chicago', chain: 'local', chain_override: false, location_confirmed: true, wishlist_note: '', ...p,
  };
}

export function sandwich(p: Partial<Sandwich> & { sandwich_id: string }): Sandwich {
  return {
    shop_id: '', name: p.sandwich_id, homemade: false, description: '', shape: 'Sub / roll', prep: 'Cold',
    bread: 'Baguette', meat: 'Turkey', compare_to: [], compare_text: '', ...p,
  };
}

export function visit(p: Partial<Visit> & { visit_id: string; sandwich_id: string }): Visit {
  return {
    date: null, date_quality: 'unknown', overall: null, bread_score: null, fillings_score: null, value_score: null,
    score_status: 'draft', mods: '', notes: '', price: null, photo_id: '', source_order: null, ...p,
  };
}

/** Small dataset covering every filter dimension. */
export const fixture: Dataset = {
  shops: [
    shop({ shop_id: 'red-star', name: 'Red Star', geography: 'West Town', lat: 41.896, lng: -87.672 }),
    shop({ shop_id: 'jp', name: "J.P. Graham's", geography: 'Downers Grove', area_type: 'suburb', lat: 41.79, lng: -88.01 }),
    shop({ shop_id: 'potbelly', name: 'Potbelly', chain: 'chain', geography: 'Loop', lat: 41.881, lng: -87.628 }),
    shop({ shop_id: 'wish', name: 'Wish Deli', status: 'wishlist', geography: 'Logan Square', lat: 41.923, lng: -87.708, wishlist_note: 'own bread' }),
    shop({ shop_id: 'nowhere', name: 'No Pin', lat: null, lng: null }),
  ],
  sandwiches: [
    sandwich({ sandwich_id: 'rs-italian', shop_id: 'red-star', name: 'Italian', meat: 'Italian cold cuts', bread: 'Baguette', prep: 'Toasted' }),
    sandwich({ sandwich_id: 'rs-turkey', shop_id: 'red-star', name: 'Turkey', meat: 'Turkey', bread: 'Ciabatta', prep: 'Cold' }),
    sandwich({ sandwich_id: 'jp-club', shop_id: 'jp', name: 'Club', meat: 'Turkey', bread: 'Sourdough', shape: 'Sliced bread', prep: 'Toasted', compare_to: ['rs-turkey'] }),
    sandwich({ sandwich_id: 'pb-wreck', shop_id: 'potbelly', name: 'Wreck', meat: 'Ham', bread: 'Hoagie', prep: 'Toasted' }),
    sandwich({ sandwich_id: 'home-blt', homemade: true, name: 'Home BLT', meat: 'Other', bread: 'Sourdough', shape: 'Sliced bread' }),
  ],
  visits: [
    visit({ visit_id: 'rs-italian-1', sandwich_id: 'rs-italian', overall: 9, date: '2022-03-01', date_quality: 'exact', price: 14, source_order: 1 }),
    visit({ visit_id: 'rs-turkey-1', sandwich_id: 'rs-turkey', overall: 6, source_order: 2 }),
    visit({ visit_id: 'jp-club-1', sandwich_id: 'jp-club', overall: 7, date: '2023-06-10', date_quality: 'exact', source_order: 3, bread_score: 4 }),
    visit({ visit_id: 'jp-club-2', sandwich_id: 'jp-club', overall: 8, date: '2024-01-05', date_quality: 'exact', source_order: 4, bread_score: 5 }),
    visit({ visit_id: 'pb-wreck-1', sandwich_id: 'pb-wreck', overall: 5, date: '2024-02-01', date_quality: 'exact', source_order: 5, price: 10 }),
    visit({ visit_id: 'home-blt-1', sandwich_id: 'home-blt', overall: 7, source_order: 6 }),
  ],
  lists: { bread: ['Baguette', 'Ciabatta', 'Sourdough', 'Hoagie'], meat: ['Turkey', 'Ham', 'Italian cold cuts', 'Other'] },
};
