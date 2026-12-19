/**
 * Chain flags: shops someone marked as a chain, so New mode leaves them out. The owner's flags count at once;
 * anyone else's wait in the Chains tab until he approves or rejects them.
 */
import { normalizeName } from '../../web/src/domain/area';
import type { ChainFlag } from '../../web/src/domain/api-types';
import { rowsToObjects, str } from './rows';
import { upsert, type Tables } from './store';
import { InputError } from './writes';

/** At most this many flags wait for review, so a stranger can't fill the tab. */
export const MAX_PENDING = 100;

export function readChains(t: Tables): ChainFlag[] {
  return rowsToObjects(t.Chains.read())
    .map((r) => ({
      chain_id: str(r.chain_id), name: str(r.name), status: str(r.status) as ChainFlag['status'],
      flagged_by: str(r.flagged_by), flagged_at: str(r.flagged_at),
    }))
    .filter((c) => c.chain_id);
}

/** Names of approved chains: public, for every app. */
export function approvedChains(t: Tables): string[] {
  return readChains(t).filter((c) => c.status === 'approved').map((c) => c.name);
}

export function flagChain(t: Tables, rawName: unknown, email: string, owner: boolean, today: string): ChainFlag['status'] {
  const name = String(rawName ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const chain_id = normalizeName(name);
  if (!chain_id) throw new InputError('Shop name is required');
  const all = readChains(t);
  const had = all.find((c) => c.chain_id === chain_id);
  if (had?.status === 'approved') return 'approved';
  // He said no once: someone else flagging it again doesn't bring it back.
  if (!owner && had) return had.status;
  if (!owner && all.filter((c) => c.status === 'pending').length >= MAX_PENDING) throw new InputError('Too many flags are waiting for review');
  const status = owner ? 'approved' : 'pending';
  upsert(t.Chains, 'Chains', [{ chain_id, name, status, flagged_by: email, flagged_at: today }]);
  return status;
}

/** The owner approves or rejects a flag; rejecting an approved one puts the shop back. */
export function reviewChain(t: Tables, chainId: unknown, approve: unknown): ChainFlag['status'] {
  const id = String(chainId ?? '');
  if (!readChains(t).some((c) => c.chain_id === id)) throw new InputError('Unknown chain flag');
  const status = approve === true ? 'approved' : 'rejected';
  upsert(t.Chains, 'Chains', [{ chain_id: id, status }]);
  return status;
}
