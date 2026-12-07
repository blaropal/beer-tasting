import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogSearchResponseSchema } from '@beer/shared';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { catalogSyncedAt, normalizeSearch, searchCatalog, storeCatalog } from './catalog.ts';
import { startCatalogSync, syncCatalog, type CatalogProvider } from './sync.ts';
import {
  fetchVinbudinBeers,
  parseVinbudinResponse,
  styleLabel,
  type CatalogProduct,
} from './vinbudin.ts';

const fixture: unknown = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, 'fixtures/vinbudin-beer.json'), 'utf-8'),
);
const products = parseVinbudinResponse(fixture);
const provider = (list: CatalogProduct[] = products): CatalogProvider => ({
  fetchAll: async () => list,
});

describe('Vínbúðin response', () => {
  it('maps the products and skips malformed ones', () => {
    expect(products.map((p) => p.externalId)).toEqual([
      '31088',
      '62748',
      '18198',
      '62885',
      '13441',
    ]);
    expect(products[0]).toEqual({
      externalId: '31088',
      name: 'Anarkist New England IPA',
      brewery: 'Theodor Schiötz',
      styleCode: 'NEIPA',
      style: 'New England IPA',
      abv: 5.4,
      volumeMl: 440,
      country: 'Danmörk',
      // The source repeats the name as the description; that is no description.
      description: null,
      imageUrl: 'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/medium/31088_r.jpg',
      priceIsk: expect.any(Number),
    });
    expect(products[1]).toMatchObject({ brewery: 'Ölvisholt ehf.', style: 'Imperial Stout' });
  });

  it('labels Icelandic style codes and falls back to the broader group', () => {
    expect(products.map((p) => p.style)).toEqual([
      'New England IPA',
      'Imperial Stout',
      'Fruit Beer',
      'Lager',
      'Lambic',
    ]);
    expect(styleLabel('UNKNOWN', null)).toBeNull();
    expect(styleLabel(null, '62HV')).toBe('Wheat Beer');
  });

  it('rejects a response it does not recognise', () => {
    expect(() => parseVinbudinResponse({ nope: true })).toThrow();
    expect(() => parseVinbudinResponse({ d: 'not json' })).toThrow();
  });

  it('fetches with JSON headers and fails on errors or an empty list', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    expect(await fetchVinbudinBeers(fetchImpl, 'https://example.test')).toHaveLength(5);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://example.test',
      expect.objectContaining({
        headers: expect.objectContaining({ accept: 'application/json' }),
      }),
    );

    await expect(
      fetchVinbudinBeers(async () => new Response('down', { status: 503 })),
    ).rejects.toThrow(/503/);
    const empty = { d: JSON.stringify({ data: [], total: 0 }) };
    await expect(
      fetchVinbudinBeers(async () => new Response(JSON.stringify(empty), { status: 200 })),
    ).rejects.toThrow(/no beers/);
  });
});

describe('normalizeSearch', () => {
  it('folds case, accents and Icelandic letters', () => {
    expect(normalizeSearch('  Ölvisholt  LAVA ')).toBe('olvisholt lava');
    expect(normalizeSearch('Þór Garðs Ægir Schiøtz')).toBe('thor gards aegir schiotz');
    expect(normalizeSearch('Úlfur Íslenskur Ýr Éljagangur')).toBe('ulfur islenskur yr eljagangur');
  });
});

describe('catalog store and search', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(async () => {
    await t.close();
  });

  const names = (q: string) => searchCatalog(t.db, q).map((b) => b.name);

  it('finds beers by name or producer, ignoring accents, case and word order', async () => {
    await syncCatalog(t.db, provider(), new Date('2026-12-07T06:00:00Z'));
    expect(catalogSyncedAt(t.db)).toBe('2026-12-07T06:00:00.000Z');
    expect(names('olvisholt')).toEqual(['Ölvisholt Lava Smoked Imperial Stout']);
    expect(names('STOUT lava')).toEqual(['Ölvisholt Lava Smoked Imperial Stout']);
    expect(names('SCHIOTZ')).toEqual(['Anarkist New England IPA']);
    expect(names('%')).toEqual([]);
    expect(names('zzz')).toEqual([]);
  });

  it('keeps vanished products, marked unavailable and listed last', async () => {
    await syncCatalog(t.db, provider(), new Date('2026-12-07T06:00:00Z'));
    const withoutArgo = products.filter((p) => p.name !== 'Argo Lager');
    await syncCatalog(t.db, provider(withoutArgo), new Date('2026-12-08T06:00:00Z'));

    const results = searchCatalog(t.db, 'a');
    expect(results.at(-1)).toMatchObject({ name: 'Argo Lager', available: false });
    expect(results.filter((b) => b.available)).toHaveLength(4);
  });

  it('keeps the previous catalog when a sync fails', async () => {
    storeCatalog(t.db, products, new Date('2026-12-07T06:00:00Z'));
    const failing: CatalogProvider = {
      fetchAll: async () => {
        throw new Error('down');
      },
    };
    await expect(syncCatalog(t.db, failing)).rejects.toThrow('down');
    expect(names('lava')).toHaveLength(1);
    expect(catalogSyncedAt(t.db)).toBe('2026-12-07T06:00:00.000Z');
  });

  it('syncs on start only when the catalog is missing or stale', async () => {
    const fetchAll = vi.fn(async () => products);
    const log = { info: vi.fn(), warn: vi.fn() };
    const stop = startCatalogSync(t.db, log, { fetchAll });
    await vi.waitFor(() => expect(catalogSyncedAt(t.db)).not.toBeNull());
    stop();
    expect(fetchAll).toHaveBeenCalledTimes(1);

    const stopAgain = startCatalogSync(t.db, log, { fetchAll });
    await new Promise((r) => setTimeout(r, 20));
    stopAgain();
    expect(fetchAll).toHaveBeenCalledTimes(1); // fresh: no second download
  });

  it('serves GET /api/catalog/search', async () => {
    const empty = await t.app.inject({ method: 'GET', url: '/api/catalog/search?q=lava' });
    expect(empty.json()).toEqual({ beers: [], syncedAt: null });

    await syncCatalog(t.db, provider());
    const res = await t.app.inject({ method: 'GET', url: '/api/catalog/search?q=ÖLVISHOLT' });
    const body = catalogSearchResponseSchema.parse(res.json());
    expect(body.beers.map((b) => b.externalId)).toEqual(['62748']);
    expect(body.syncedAt).not.toBeNull();

    const health = await t.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.json().catalogSyncedAt).toBe(body.syncedAt);

    expect((await t.app.inject({ method: 'GET', url: '/api/catalog/search?q=a' })).statusCode).toBe(
      400,
    );
  });
});
