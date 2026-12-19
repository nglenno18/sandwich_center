import { useState } from 'preact/hooks';
import type { ChainFlag } from '../domain/api-types';

/**
 * The owner's list of chain flags: others' flags waiting for him (approve or reject) and the chains he's
 * hiding (unhide). Loaded when he opens it.
 */
export function ChainReview({ load, review }: {
  load: () => Promise<ChainFlag[]>;
  review: (f: ChainFlag, approve: boolean) => Promise<void>;
}) {
  const [flags, setFlags] = useState<ChainFlag[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const open = async () => {
    setError('');
    try { setFlags(await load()); } catch (e) { setError((e as Error).message); }
  };
  const act = async (f: ChainFlag, approve: boolean) => {
    setBusy(f.chain_id);
    setError('');
    try {
      await review(f, approve);
      setFlags((fs) => fs?.map((x) => (x.chain_id === f.chain_id ? { ...x, status: approve ? 'approved' : 'rejected' } : x)) ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const pending = flags?.filter((f) => f.status === 'pending') ?? [];
  const hidden = flags?.filter((f) => f.status === 'approved') ?? [];
  return (
    <details class="chain-review" data-testid="chain-review" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) void open(); }}>
      <summary class="discover-sub">Chains you hide</summary>
      {!flags && !error && <p class="muted small">Loading…</p>}
      {error && <p class="error small" role="alert">{error}</p>}
      {flags && (
        <>
          <h4 class="small">Flagged by others · {pending.length}</h4>
          {!pending.length && <p class="muted small">Nothing waiting for you.</p>}
          <ul class="shop-rows">
            {pending.map((f) => (
              <li key={f.chain_id} class="shop-row" data-testid="chain-pending">
                <div class="shop-row-body"><strong>{f.name}</strong><div class="muted small">{[f.flagged_by, f.flagged_at].filter(Boolean).join(' · ')}</div></div>
                <div class="discover-actions">
                  <button type="button" class="link" disabled={busy === f.chain_id} onClick={() => act(f, true)} data-testid="chain-approve">Hide it</button>
                  <button type="button" class="link" disabled={busy === f.chain_id} onClick={() => act(f, false)} data-testid="chain-reject">Keep it</button>
                </div>
              </li>
            ))}
          </ul>
          <h4 class="small">Hidden as chains · {hidden.length}</h4>
          <ul class="shop-rows">
            {hidden.map((f) => (
              <li key={f.chain_id} class="shop-row" data-testid="chain-hidden">
                <div class="shop-row-body"><strong>{f.name}</strong></div>
                <button type="button" class="link small" disabled={busy === f.chain_id} onClick={() => act(f, false)} data-testid="chain-unhide">Unhide</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
