import type { Sandwich, Shop, Visit } from './types';

/** Payloads for authenticated writes (POST to the Apps Script web app). Shared by web and apps-script. */
export type ShopInput = Partial<Omit<Shop, 'shop_id'>> & { shop_id?: string; name?: string };
export type SandwichInput = Partial<Omit<Sandwich, 'sandwich_id'>> & { sandwich_id?: string };
export type VisitInput = Partial<Omit<Visit, 'visit_id' | 'sandwich_id'>> & { visit_id?: string };

export interface SaveVisitInput {
  /** Existing shop to use, or a new shop to create. Omit both for homemade. */
  shop_id?: string;
  new_shop?: ShopInput;
  sandwich: SandwichInput;
  visit: VisitInput;
}

export interface SaveVisitResult {
  shop_id: string;
  sandwich_id: string;
  visit_id: string;
}

export interface UploadPhotoInput {
  mime_type: string;
  base64: string;
}

export type WriteRequest =
  | { action: 'whoami' }
  | { action: 'saveVisit'; data: SaveVisitInput }
  | { action: 'saveShop'; data: ShopInput }
  | { action: 'uploadPhoto'; data: UploadPhotoInput }
  | { action: 'geocode'; data: { query: string } }
  | { action: 'saveRanking'; data: { order: string[] } }
  | { action: 'saveScores'; data: { scores: { visit_id: string; overall: number }[]; order?: string[] } };

export interface GeocodeResult {
  lat: number;
  lng: number;
  formatted_address: string;
  neighborhood: string;
  locality: string;
}

/** A place from the Apps Script's Google Places search. The app decides what counts as a sandwich shop. */
export interface GooglePlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string; // Google's full address: "123 Main St, Downers Grove, IL 60515, USA"
  type: string; // primary type, e.g. "sandwich_shop"
  label: string; // its display name, e.g. "Sandwich shop"
  types: string[];
}
