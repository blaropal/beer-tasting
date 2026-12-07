import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { HealthResponse } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { appMeta, META_KEYS } from '../db/schema.ts';

export function registerHealthRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/health', async (request, reply): Promise<HealthResponse> => {
    try {
      const row = db
        .select({ value: appMeta.value })
        .from(appMeta)
        .where(eq(appMeta.key, META_KEYS.catalogSyncedAt))
        .get();
      return { ok: true, catalogSyncedAt: row?.value ?? null };
    } catch (err) {
      request.log.error({ err }, 'health check failed');
      reply.code(503);
      return { ok: false, catalogSyncedAt: null };
    }
  });
}
