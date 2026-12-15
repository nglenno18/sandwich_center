import { useState } from 'preact/hooks';
import type { GeocodeResult, ShopInput } from '../domain/api-types';

export function ShopFields({ shop, setShop, geocode }: {
  shop: ShopInput; setShop: (s: ShopInput) => void; geocode: (q: string) => Promise<GeocodeResult>;
}) {
  const [looking, setLooking] = useState(false);
  const [msg, setMsg] = useState('');
  const lookup = async () => {
    const q = [shop.name, shop.address].filter(Boolean).join(', ');
    if (!q) return;
    setLooking(true);
    setMsg('');
    try {
      const g = await geocode(q);
      setShop({
        ...shop, address: g.formatted_address, lat: g.lat, lng: g.lng,
        geography: g.locality && g.locality !== 'Chicago' ? g.locality : g.neighborhood || g.locality,
        area_type: g.locality === 'Chicago' ? 'chicago' : 'suburb',
      });
      setMsg('Found it.');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLooking(false);
    }
  };
  return (
    <div class="subform">
      <label class="field"><span>Shop name</span>
        <input required value={shop.name ?? ''} onInput={(e) => setShop({ ...shop, name: (e.target as HTMLInputElement).value })} /></label>
      <label class="field"><span>Address or cross streets</span>
        <span class="inline">
          <input value={shop.address ?? ''} onInput={(e) => setShop({ ...shop, address: (e.target as HTMLInputElement).value, lat: undefined, lng: undefined })} />
          <button type="button" class="button button-secondary" onClick={lookup} disabled={looking}>{looking ? '…' : 'Look up'}</button>
        </span>
      </label>
      {msg && <p class="muted" role="status">{msg}{shop.lat != null ? ` ${shop.geography ?? ''}` : ''}</p>}
      <label class="field"><span>Neighborhood or suburb</span>
        <input value={shop.geography ?? ''} onInput={(e) => setShop({ ...shop, geography: (e.target as HTMLInputElement).value })} /></label>
      <label class="field"><span>Chain or local</span>
        <select value={shop.chain ?? 'local'} onChange={(e) => setShop({ ...shop, chain: (e.target as HTMLSelectElement).value as 'chain' | 'local' })}>
          <option value="local">Local</option><option value="chain">Chain (3+ locations)</option>
        </select></label>
    </div>
  );
}
