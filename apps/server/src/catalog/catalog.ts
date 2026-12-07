import { and, asc, eq, like, notInArray } from 'drizzle-orm';
import { CATALOG_RESULTS_MAX, type CatalogBeer } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { appMeta, catalogBeers, META_KEYS, type CatalogBeerRow } from '../db/schema.ts';
import type { Reader } from '../domain/queries.ts';
import type { CatalogProduct } from './vinbudin.ts';

/**
 * Lower-case and accent-free, with Icelandic letters spelled out, so
 * "olvisholt" finds "Ölvisholt" and "thor" finds "Þór" (DESIGN.md §6.3).
 */
export function normalizeSearch(value: string): string {
  return value
    .toLocaleLowerCase('is')
    .replace(/ð/g, 'd')
    .replace(/þ/g, 'th')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Upserts the downloaded products and marks the ones that vanished as
 * unavailable, all in one transaction; then records the sync time.
 */
export function storeCatalog(db: Db, products: CatalogProduct[], now: Date): void {
  const at = now.toISOString();
  db.transaction((tx) => {
    for (const p of products) {
      const row = {
        source: 'VINBUDIN' as const,
        externalId: p.externalId,
        name: p.name,
        brewery: p.brewery,
        styleCode: p.styleCode,
        style: p.style,
        abv: p.abv,
        volumeMl: p.volumeMl,
        country: p.country,
        description: p.description,
        imageUrl: p.imageUrl,
        priceIsk: p.priceIsk,
        searchText: normalizeSearch(`${p.name} ${p.brewery ?? ''}`),
        available: true,
        syncedAt: at,
      };
      tx.insert(catalogBeers)
        .values(row)
        .onConflictDoUpdate({ target: [catalogBeers.source, catalogBeers.externalId], set: row })
        .run();
    }
    tx.update(catalogBeers)
      .set({ available: false })
      .where(
        and(
          eq(catalogBeers.source, 'VINBUDIN'),
          notInArray(
            catalogBeers.externalId,
            products.map((p) => p.externalId),
          ),
        ),
      )
      .run();
    tx.insert(appMeta)
      .values({ key: META_KEYS.catalogSyncedAt, value: at, updatedAt: at })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: at, updatedAt: at } })
      .run();
  });
}

export function catalogSyncedAt(db: Reader): string | null {
  return (
    db
      .select({ value: appMeta.value })
      .from(appMeta)
      .where(eq(appMeta.key, META_KEYS.catalogSyncedAt))
      .get()?.value ?? null
  );
}

function toCatalogBeer(row: CatalogBeerRow): CatalogBeer {
  return {
    source: 'VINBUDIN',
    externalId: row.externalId,
    name: row.name,
    brewery: row.brewery,
    style: row.style,
    abv: row.abv,
    volumeMl: row.volumeMl,
    country: row.country,
    description: row.description,
    imageUrl: row.imageUrl,
    available: row.available,
  };
}

/** Every word must appear in the name or producer. Available products first. */
export function searchCatalog(db: Reader, query: string): CatalogBeer[] {
  // LIKE wildcards can't be escaped without an ESCAPE clause; they never matter in names.
  const words = normalizeSearch(query.replace(/[\\%_]/g, ' '))
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return [];
  const rows = db
    .select()
    .from(catalogBeers)
    .where(and(...words.map((w) => like(catalogBeers.searchText, `%${w}%`))))
    .orderBy(asc(catalogBeers.name))
    .all();
  const first = normalizeSearch(query);
  return rows
    .sort(
      (a, b) =>
        Number(b.available) - Number(a.available) ||
        Number(b.searchText.startsWith(first)) - Number(a.searchText.startsWith(first)),
    )
    .slice(0, CATALOG_RESULTS_MAX)
    .map(toCatalogBeer);
}
