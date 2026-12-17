import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleGet } from './api';
import { fakeTables } from './fakes';
import { readDataset, upsert } from './store';

let t: ReturnType<typeof fakeTables>;
beforeEach(() => {
  t = fakeTables();
  upsert(t.Shops, 'Shops', [{ shop_id: 'red-star', name: 'Red Star', address: '2725 N Milwaukee Ave', lat: 41.93, lng: -87.71 }]);
});
const withLock = <T,>(fn: () => T) => fn();
const photo = { id: 'drive-1', by: 'Pat', by_uri: 'https://maps.google.com/contrib/1' };

describe('shopPhotos', () => {
  it('looks a shop up once, keeps the photos in the Shops tab and serves them from there after', () => {
    const find = vi.fn(() => [photo]);
    expect(handleGet({ action: 'shopPhotos', shop_id: 'red-star' }, t, { findPlacePhotos: find, withLock })).toEqual({ ok: true, photos: [photo] });
    expect(find).toHaveBeenCalledWith({ name: 'Red Star', address: '2725 N Milwaukee Ave', lat: 41.93, lng: -87.71 });
    expect(readDataset(t).shops[0].place_photos).toEqual([photo]);
    expect(handleGet({ action: 'shopPhotos', shop_id: 'red-star' }, t, { findPlacePhotos: find, withLock })).toEqual({ ok: true, photos: [photo] });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('remembers when Google has no photos, so it does not ask again', () => {
    const find = vi.fn(() => []);
    handleGet({ action: 'shopPhotos', shop_id: 'red-star' }, t, { findPlacePhotos: find, withLock });
    handleGet({ action: 'shopPhotos', shop_id: 'red-star' }, t, { findPlacePhotos: find, withLock });
    expect(find).toHaveBeenCalledTimes(1);
    expect(readDataset(t).shops[0].place_photos).toEqual([]);
  });

  it('says so when no Places key is set up, and rejects unknown shops', () => {
    expect(handleGet({ action: 'shopPhotos', shop_id: 'red-star' }, t, { findPlacePhotos: null, withLock })).toEqual({ ok: true, photos: [], enabled: false });
    expect(readDataset(t).shops[0].place_photos).toBeUndefined();
    expect(handleGet({ action: 'shopPhotos', shop_id: 'nope' }, t, { findPlacePhotos: null, withLock })).toMatchObject({ ok: false });
  });
});
