import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markChains, type OtherShop } from '../domain/area';
import { chainNames, hideChainLocally, refreshChains, setApprovedChains, unhideChainLocally } from './chains';

const shop = (name: string): OtherShop => ({ id: name, name, lat: 41.9, lng: -87.6, kind: 'Deli', address: '', website: '' });

describe('markChains', () => {
  it('marks places named like a flagged chain, leaving others alone', () => {
    const out = markChains([shop('Mr. Submarine'), shop("Mr Submarine #12"), shop('Bari Foods')], ['Mr Submarine']);
    expect(out.map((o) => !!o.chain)).toEqual([true, true, false]);
    expect(markChains([shop('Bari')], [])).toEqual([shop('Bari')]);
  });
});

describe('chain list on the device', () => {
  beforeEach(() => { setApprovedChains([]); unhideChainLocally('Bari Foods'); });
  it('adds my own pending flags to the approved list until I unhide them', () => {
    setApprovedChains(['Honey Baked Ham']);
    hideChainLocally('Bari Foods');
    expect(chainNames()).toEqual(['Honey Baked Ham', 'Bari Foods']);
    unhideChainLocally('Bari Foods');
    expect(chainNames()).toEqual(['Honey Baked Ham']);
  });
  it('loads the approved list and keeps the last one when offline', async () => {
    await refreshChains('https://x.test/exec', vi.fn(async () => new Response(JSON.stringify({ ok: true, chains: ['Mr. Submarine'] }))) as unknown as typeof fetch);
    expect(chainNames()).toEqual(['Mr. Submarine']);
    await refreshChains('https://x.test/exec', vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch);
    expect(chainNames()).toEqual(['Mr. Submarine']);
  });
});
