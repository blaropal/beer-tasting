import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CATALOG_QUERY_MAX, CATALOG_QUERY_MIN, type CatalogSearchResponse } from '@beer/shared';
import { catalogSyncedAt, searchCatalog } from '../catalog/catalog.ts';
import type { Db } from '../db/client.ts';
import { sendValidationError } from './errors.ts';

const querySchema = z.object({
  q: z.string().trim().min(CATALOG_QUERY_MIN).max(CATALOG_QUERY_MAX),
});

/** Catalog search for the create wizard (DESIGN.md §6.3). Reads our cached copy only. */
export function registerCatalogRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/catalog/search', async (request, reply) => {
    const query = querySchema.safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error);
    const response: CatalogSearchResponse = {
      beers: searchCatalog(db, query.data.q),
      syncedAt: catalogSyncedAt(db),
    };
    return response;
  });
}
