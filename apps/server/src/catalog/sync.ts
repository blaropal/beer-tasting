import type { Db } from '../db/client.ts';
import { catalogSyncedAt, storeCatalog } from './catalog.ts';
import { fetchVinbudinBeers, type CatalogProduct } from './vinbudin.ts';

export type CatalogProvider = { fetchAll: () => Promise<CatalogProduct[]> };

export const vinbudinProvider: CatalogProvider = { fetchAll: () => fetchVinbudinBeers() };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Downloads the catalog and stores it. On failure the previous catalog is
 * kept and the error propagates to the caller (DESIGN.md §6.3).
 */
export async function syncCatalog(
  db: Db,
  provider: CatalogProvider,
  now: Date = new Date(),
): Promise<number> {
  const products = await provider.fetchAll();
  storeCatalog(db, products, now);
  return products.length;
}

type Log = {
  info: (obj: object, msg: string) => void;
  warn: (obj: object, msg: string) => void;
};

/**
 * Syncs on startup when the catalog is missing or older than a day, then
 * checks hourly, so a failed sync is retried within the hour.
 */
export function startCatalogSync(
  db: Db,
  log: Log,
  provider: CatalogProvider = vinbudinProvider,
  options: { staleAfterMs?: number; checkEveryMs?: number } = {},
): () => void {
  const staleAfterMs = options.staleAfterMs ?? DAY_MS;
  let running = false;

  const tick = async () => {
    const last = catalogSyncedAt(db);
    if (running || (last && Date.now() - new Date(last).getTime() < staleAfterMs)) return;
    running = true;
    try {
      const count = await syncCatalog(db, provider);
      log.info({ count }, 'catalog synced');
    } catch (err) {
      log.warn({ err }, 'catalog sync failed; keeping the previous catalog');
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), options.checkEveryMs ?? 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}
