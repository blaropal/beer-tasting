import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pairingCodes, rooms } from '../db/schema.ts';
import { createPairingCode } from '../domain/pairing.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { createRoom } from '../test/sockets.ts';
import { INACTIVE_ROOM_TTL_MS, runCleanup, UNSTARTED_ROOM_TTL_MS } from './cleanup.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

async function roomCreatedAt(createdAt: Date, status: 'LOBBY' | 'IN_PROGRESS' | 'FINISHED') {
  const { code } = await createRoom(t);
  t.db
    .update(rooms)
    .set({ createdAt: createdAt.toISOString(), lastActivityAt: createdAt.toISOString(), status })
    .where(eq(rooms.code, code))
    .run();
  return code;
}

describe('runCleanup', () => {
  it('deletes only rooms that never started within 7 days', async () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const old = new Date(now.getTime() - UNSTARTED_ROOM_TTL_MS - 1000);
    const recent = new Date(now.getTime() - UNSTARTED_ROOM_TTL_MS + 60_000);

    const oldLobby = await roomCreatedAt(old, 'LOBBY');
    const recentLobby = await roomCreatedAt(recent, 'LOBBY');
    const oldFinished = await roomCreatedAt(old, 'FINISHED');
    const oldInProgress = await roomCreatedAt(old, 'IN_PROGRESS');

    expect(runCleanup(t.db, now).rooms).toBe(1);
    expect(findRoomByCode(t.db, oldLobby)).toBeUndefined();
    for (const code of [recentLobby, oldFinished, oldInProgress]) {
      expect(findRoomByCode(t.db, code)).toBeDefined();
    }
  });

  it('deletes IN_PROGRESS rooms after 30 days without activity', async () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const stale = new Date(now.getTime() - INACTIVE_ROOM_TTL_MS - 1000);
    const staleRoom = await roomCreatedAt(stale, 'IN_PROGRESS');
    const activeRoom = await roomCreatedAt(stale, 'IN_PROGRESS');
    t.db
      .update(rooms)
      .set({ lastActivityAt: new Date(now.getTime() - 60_000).toISOString() })
      .where(eq(rooms.code, activeRoom))
      .run();
    const staleFinished = await roomCreatedAt(stale, 'FINISHED');

    expect(runCleanup(t.db, now).rooms).toBe(1);
    expect(findRoomByCode(t.db, staleRoom)).toBeUndefined();
    expect(findRoomByCode(t.db, activeRoom)).toBeDefined();
    expect(findRoomByCode(t.db, staleFinished)).toBeDefined();
  });

  it('purges used and expired pairing codes', async () => {
    const { code } = await createRoom(t);
    const room = findRoomByCode(t.db, code)!;
    // The room was just created, so it is not itself due for cleanup.
    const now = new Date();
    createPairingCode(t.db, room, 'HOST_REMOTE', null, new Date(now.getTime() - 10 * 60_000)); // expired
    createPairingCode(t.db, room, 'HOST_REMOTE', null, now); // still valid
    const used = createPairingCode(t.db, room, 'HOST_REMOTE', null, now);
    if (typeof used === 'string') throw new Error(used);
    const [, , usedRow] = t.db.select().from(pairingCodes).all();
    t.db
      .update(pairingCodes)
      .set({ usedAt: now.toISOString() })
      .where(eq(pairingCodes.id, usedRow!.id))
      .run();

    expect(runCleanup(t.db, now)).toEqual({ rooms: 0, pairingCodes: 2 });
    expect(t.db.select().from(pairingCodes).all()).toHaveLength(1);
  });
});
