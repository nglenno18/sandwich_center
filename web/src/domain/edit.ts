import type { SaveVisitInput } from './api-types';
import type { Sandwich, SandwichView } from './types';

/** The sandwich fields the edit page changes. */
export type SandwichEdit = Pick<Sandwich, 'shop_id' | 'homemade' | 'custom' | 'name' | 'description' | 'shape' | 'prep' | 'bread' | 'meat' | 'compare_to' | 'compare_text'>;

export function editableFields(s: Sandwich): SandwichEdit {
  return {
    shop_id: s.shop_id, homemade: s.homemade, custom: !!s.custom, name: s.name, description: s.description, shape: s.shape, prep: s.prep,
    bread: s.bread, meat: s.meat, compare_to: [...s.compare_to], compare_text: s.compare_text,
  };
}

/**
 * Save sandwich details through saveVisit, naming an existing visit with no visit fields, so the visit
 * itself is left as it is (apart from a new photo, if one is given). This works with the Apps Script that's already deployed.
 */
export function sandwichEditPayload(sandwichId: string, visitId: string, e: SandwichEdit, photoId?: string): SaveVisitInput {
  const shopId = e.homemade ? '' : e.shop_id;
  return {
    shop_id: e.homemade ? undefined : shopId,
    sandwich: {
      sandwich_id: sandwichId, shop_id: shopId, homemade: e.homemade, custom: !e.homemade && !!e.custom, name: e.name.trim(), description: e.description,
      shape: e.shape, prep: e.prep, bread: e.bread.trim(), meat: e.meat.trim(),
      compare_to: e.compare_to.filter((id) => id && id !== sandwichId), compare_text: e.compare_text,
    },
    visit: photoId ? { visit_id: visitId, photo_id: photoId } : { visit_id: visitId },
  };
}

/** Summary line numbers for a shop page. */
export function shopSummary(views: SandwichView[]) {
  const scored = views.filter((v) => v.score != null);
  return {
    sandwiches: views.length,
    visits: views.reduce((n, v) => n + v.visits.length, 0),
    avg: scored.length ? scored.reduce((n, v) => n + v.score!, 0) / scored.length : null,
    best: scored.length ? Math.max(...scored.map((v) => v.score!)) : null,
  };
}
