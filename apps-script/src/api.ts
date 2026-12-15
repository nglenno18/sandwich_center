import { readDataset, type Tables } from './store';

export const API_VERSION = 1;

export interface ApiResponse {
  ok: boolean;
  error?: string;
  [k: string]: unknown;
}

export function handleGet(params: Record<string, string>, tables: Tables): ApiResponse {
  const action = params.action ?? 'all';
  if (action === 'all') return { ok: true, version: API_VERSION, fetched_at: new Date().toISOString(), ...readDataset(tables) };
  if (action === 'ping') return { ok: true, version: API_VERSION };
  return { ok: false, error: `unknown action: ${action}` };
}
