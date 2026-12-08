import { and, eq, isNotNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { pairingCodes, rooms } from '../db/schema.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rooms that never started are deleted after this long (DESIGN.md §9.5). */
export const UNSTARTED_ROOM_TTL_MS = 7 * DAY_MS;
/** IN_PROGRESS rooms without activity are deleted after this long (DESIGN.md §9.5). */
export const INACTIVE_ROOM_TTL_MS = 30 * DAY_MS;

/**
 * Retention (DESIGN.md §9.5): FINISHED rooms are kept indefinitely; LOBBY
 * rooms never started are deleted after 7 days; IN_PROGRESS rooms without
 * activity for 30 days are deleted; used or expired pairing codes are purged. Deleting a room cascades to all of its data.
 */
export function runCleanup(db: Db, now: Date): { rooms: number; pairingCodes: number } {
  const roomCutoff = new Date(now.getTime() - UNSTARTED_ROOM_TTL_MS).toISOString();
  const deletedRooms = db
    .delete(rooms)
    .where(and(eq(rooms.status, 'LOBBY'), lt(rooms.createdAt, roomCutoff)))
    .run();
  const inactiveCutoff = new Date(now.getTime() - INACTIVE_ROOM_TTL_MS).toISOString();
  const deletedInactive = db
    .delete(rooms)
    .where(
      and(
        eq(rooms.status, 'IN_PROGRESS'),
        lt(
          sql`coalesce(${rooms.lastActivityAt}, ${rooms.startedAt}, ${rooms.createdAt})`,
          inactiveCutoff,
        ),
      ),
    )
    .run();
  const deletedCodes = db
    .delete(pairingCodes)
    .where(or(isNotNull(pairingCodes.usedAt), lt(pairingCodes.expiresAt, now.toISOString())))
    .run();
  return {
    rooms: deletedRooms.changes + deletedInactive.changes,
    pairingCodes: deletedCodes.changes,
  };
}

/** Runs the cleanup now and then every `intervalMs`. Returns a stop function. */
export function startCleanupJob(
  db: Db,
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void },
  intervalMs = 60 * 60 * 1000,
): () => void {
  const tick = () => {
    try {
      const result = runCleanup(db, new Date());
      if (result.rooms > 0 || result.pairingCodes > 0) log.info(result, 'cleanup');
    } catch (err) {
      log.error({ err }, 'cleanup failed');
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
