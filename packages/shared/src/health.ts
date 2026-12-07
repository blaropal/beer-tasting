import { z } from 'zod';

/** Response of `GET /api/health` (DESIGN.md §10.1). */
export const healthResponseSchema = z.object({
  ok: z.boolean(),
  catalogSyncedAt: z.string().nullable(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
