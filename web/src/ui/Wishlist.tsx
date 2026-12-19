import { useState } from 'preact/hooks';
import type { GeocodeResult, ShopInput } from '../domain/api-types';
import { ShopFields } from './ShopFields';

/** "Add a shop" to the Want to try list by name and address. Lives in the map's Want to try mode. */
export function AddShop({ onAdd, geocode }: { onAdd: (s: ShopInput) => Promise<void>; geocode: (q: string) => Promise<GeocodeResult> }) {
  const [open, setOpen] = useState(false);
  const [shop, setShop] = useState<ShopInput>({ chain: 'local' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open) return <button type="button" class="button" onClick={() => setOpen(true)}>Add a shop</button>;
  return (
    <form class="form" data-testid="add-shop" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError('');
      try {
        await onAdd({ ...shop, status: 'wishlist' });
        setShop({ chain: 'local' });
        setOpen(false);
      } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
    }}>
      <ShopFields shop={shop} setShop={setShop} geocode={geocode} />
      <label class="field"><span>Why (optional)</span>
        <input value={shop.wishlist_note ?? ''} onInput={(e) => setShop({ ...shop, wishlist_note: (e.target as HTMLInputElement).value })} /></label>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="form-actions">
        <button type="submit" class="button" disabled={busy}>{busy ? 'Saving…' : 'Add to list'}</button>
        <button type="button" class="link" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
