import { afterEach, describe, expect, it, vi } from 'vitest';
import { shop } from '../domain/fixtures';
import { fetchSuggestions, mergeSuggestions, savedSuggestions } from './detourSearch';

const cafe = shop({
  shop_id: 'oak', name: 'Léo’s Café', address: '12 Main St, Oak Park, IL 60302',
  geography: 'Oak Park', area_type: 'suburb', lat: 41.89, lng: -87.79,
});

describe('savedSuggestions', () => {
  it('matches partial words across the business, address and town without repeating the town', () => {
    const other = shop({ shop_id: 'other', name: 'Léo’s Café', address: '12 Main St' });
    expect(savedSuggestions('  OAK, 12 leos caf ', [other, cafe])).toMatchObject([{
      name: 'Léo’s Café', detail: '12 Main St, Oak Park, IL 60302', lat: 41.89, lng: -87.79, source: 'saved',
    }]);
    expect(savedSuggestions('loop', [other])[0].detail).toContain('West Loop');
  });

  it('ranks name prefixes before incidental matches and excludes shops without a valid pin', () => {
    const market = shop({ shop_id: 'market', name: 'Main Market' });
    const shops = [cafe, market, { ...market, lat: null }, { ...market, lng: 181 }, { ...market, lat: NaN }];
    expect(savedSuggestions('mai', shops).map((s) => s.name)).toEqual(['Main Market', 'Léo’s Café']);
    expect(savedSuggestions(' , ', shops)).toEqual([]);
  });
});

const point = (properties: object, lng = -87.79, lat = 41.89) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties,
});
const main = { housenumber: '12', street: 'Main St', city: 'Oak Park', state: 'Illinois', postcode: '60302' };
const response = (features: unknown[]) => Response.json({ type: 'FeatureCollection', features });
const search = (...features: unknown[]) => fetchSuggestions('main', new AbortController().signal, async () => response(features));

describe('fetchSuggestions', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('sends the typed text to Photon with a fixed Chicago bias and returns multiple exact map points', async () => {
    vi.stubEnv('VITE_PHOTON_URL', '');
    let url = '';
    const matches = await fetchSuggestions('  Café & Co  ', new AbortController().signal, async (input) => {
      url = String(input);
      return response([
        point({ name: 'Café & Co', ...main }),
        point({ name: 'Café & Co', street: 'South St', district: 'Riverside' }, -87.82, 41.85),
      ]);
    });
    const { origin, pathname, searchParams } = new URL(url);
    expect(origin + pathname).toBe('https://photon.komoot.io/api/');
    expect(Object.fromEntries(searchParams)).toMatchObject({
      q: 'Café & Co', countrycode: 'US', lat: '41.88', lon: '-87.63', lang: 'en',
    });
    expect(Number(searchParams.get('limit'))).toBeGreaterThan(1);
    expect(matches).toMatchObject([
      { name: 'Café & Co', detail: '12 Main St, Oak Park, Illinois 60302', lat: 41.89, lng: -87.79, source: 'photon' },
      { name: 'Café & Co', detail: 'South St, Riverside', lat: 41.85, lng: -87.82 },
    ]);
    expect(matches[0].id).not.toBe(matches[1].id);
  });

  it('can use another Photon endpoint and excludes credentials and persistent HTTP caching', async () => {
    vi.stubEnv('VITE_PHOTON_URL', 'https://places.example/search');
    await fetchSuggestions('123 Main', new AbortController().signal, async (input, options) => {
      const url = new URL(String(input));
      expect(url.origin + url.pathname).toBe('https://places.example/search');
      expect(url.searchParams.get('q')).toBe('123 Main');
      expect(options).toMatchObject({ cache: 'no-store', credentials: 'omit' });
      return response([]);
    });
  });

  it('uses streets and towns as labels when there is no business name', async () => {
    expect(await search(
      point(main), point({ name: 'Main St', street: 'Main St', locality: 'Brookfield' }),
      point({ name: 'Oak Park', city: 'Oak Park', state: 'Illinois' }),
      point({ name: 'Main St', street: 'Main St', housenumber: '40', city: 'Oak Park' }),
    )).toMatchObject([
      { name: '12 Main St', detail: 'Oak Park, Illinois 60302' },
      { name: 'Main St', detail: 'Brookfield' },
      { name: 'Oak Park', detail: 'Illinois' },
      { name: '40 Main St', detail: 'Oak Park' },
    ]);
  });

  it('skips invalid features without losing the valid ones', async () => {
    const matches = await search(null, {}, point({}), point({ name: {} }), point(main, -181), point(main, 0, 91),
      { ...point(main), geometry: { type: 'LineString', coordinates: [-88, 42] } },
      { ...point(main), geometry: { type: 'Point', coordinates: [null, 42] } }, point(main));
    expect(matches.map((s) => s.name)).toEqual(['12 Main St']);
  });

  it('propagates a cancelled edit even if the provider hangs', async () => {
    const edit = new AbortController();
    const pending = fetchSuggestions('main', edit.signal, () => new Promise<never>(() => {}));
    edit.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('distinguishes provider failure from zero matches', async () => {
    await expect(fetchSuggestions('main', new AbortController().signal, async () => new Response(null, { status: 429 }))).rejects.toThrow(/429/);
    await expect(search()).resolves.toEqual([]);
  });
});

describe('mergeSuggestions', () => {
  it('recognizes the same OpenStreetMap feature without merging different feature types', async () => {
    const node = { name: 'Main Deli', osm_type: 'N', osm_id: 123 };
    const remote = await search(
      point({ ...node, ...main }), point({ ...node, city: 'Oak Park' }),
      point({ ...node, osm_type: 'W', city: 'Evanston' }, -87.68, 42.04),
    );
    expect(mergeSuggestions([], remote).map((s) => s.detail)).toEqual(['12 Main St, Oak Park, Illinois 60302', 'Evanston']);
  });

  it('keeps the saved pin for a duplicate but preserves branches and neighbors', async () => {
    const saved = savedSuggestions('leo', [cafe]);
    const remote = await search(
      point({ name: "Leo's Cafe", ...main }, -87.7901),
      point({ name: "Leo's Cafe", ...main, housenumber: '16' }, -87.7902),
      point({ name: 'Other Café', ...main }),
    );
    expect(mergeSuggestions([...saved, ...saved], [...remote, ...remote])).toMatchObject([
      { name: 'Léo’s Café', source: 'saved', lng: -87.79 },
      { name: "Leo's Cafe", detail: '16 Main St, Oak Park, Illinois 60302' },
      { name: 'Other Café' },
    ]);
  });

  it('does not let an empty address obscure a named nearby branch', async () => {
    const saved = savedSuggestions('leo', [{ ...cafe, geography: '', address: '' }]);
    const remote = await search(point({ name: "Leo's Cafe", ...main }, -87.7901));
    expect(mergeSuggestions(saved, remote)).toHaveLength(2);
  });

  it('leaves space for map results on common local searches', async () => {
    const saved = savedSuggestions('deli', Array.from({ length: 20 }, (_, i) => shop({ shop_id: 'Deli ' + i })));
    const matches = mergeSuggestions(saved, await search(point({ name: 'Market Deli' }), point({ name: 'Blue Deli' })));
    expect(matches.length).toBeLessThanOrEqual(8);
    expect(matches[0].source).toBe('saved');
    expect(matches.filter((s) => s.source === 'photon')).toHaveLength(2);
  });
});
