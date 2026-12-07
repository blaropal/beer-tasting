import { and, eq, isNull, sql } from 'drizzle-orm';
import { MAX_PARTICIPANTS, type ErrorCode, type JoinInput } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { participants, type ParticipantRow, type RoomRow } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { randomToken, sha256 } from '../security.ts';

export function nameKey(displayName: string): string {
  return displayName.toLocaleLowerCase('is');
}

export function listParticipants(db: Pick<Db, 'select'>, roomId: string): ParticipantRow[] {
  return (
    db
      .select()
      .from(participants)
      .where(eq(participants.roomId, roomId))
      // rowid keeps insertion order when two tasters join in the same millisecond.
      .orderBy(participants.joinedAt, sql`rowid`)
      .all()
  );
}

export function findParticipant(
  db: Db,
  roomId: string,
  participantId: string,
): ParticipantRow | undefined {
  return db
    .select()
    .from(participants)
    .where(and(eq(participants.roomId, roomId), eq(participants.id, participantId)))
    .get();
}

export function findParticipantByToken(
  db: Db,
  roomId: string,
  token: string,
): ParticipantRow | undefined {
  return db
    .select()
    .from(participants)
    .where(and(eq(participants.roomId, roomId), eq(participants.tokenHash, sha256(token))))
    .get();
}

export type JoinResult =
  | { ok: true; participant: ParticipantRow; token: string }
  | { ok: false; error: Extract<ErrorCode, 'ROOM_FINISHED' | 'ROOM_FULL' | 'NAME_TAKEN'> };

/**
 * Adds a taster (DESIGN.md §9.3). The password is checked by the caller.
 * Joining is allowed in LOBBY and IN_PROGRESS; late joiners start from the
 * current round.
 */
export function joinRoom(
  db: Db,
  room: RoomRow,
  input: JoinInput,
  now: Date = new Date(),
): JoinResult {
  if (room.status === 'FINISHED') return { ok: false, error: 'ROOM_FINISHED' };
  const token = randomToken();
  const key = nameKey(input.displayName);

  return db.transaction((tx): JoinResult => {
    const active = tx
      .select({ id: participants.id, key: participants.displayNameKey })
      .from(participants)
      .where(and(eq(participants.roomId, room.id), isNull(participants.removedAt)))
      .all();
    if (active.some((p) => p.key === key)) return { ok: false, error: 'NAME_TAKEN' };
    if (active.length >= MAX_PARTICIPANTS) return { ok: false, error: 'ROOM_FULL' };

    const participant: ParticipantRow = {
      id: newId(now.getTime()),
      roomId: room.id,
      displayName: input.displayName,
      displayNameKey: key,
      tokenHash: sha256(token),
      joinedAt: now.toISOString(),
      lastSeenAt: null,
      removedAt: null,
    };
    tx.insert(participants).values(participant).run();
    return { ok: true, participant, token };
  });
}

export function touchParticipant(db: Db, participantId: string, now: Date = new Date()): void {
  db.update(participants)
    .set({ lastSeenAt: now.toISOString() })
    .where(eq(participants.id, participantId))
    .run();
}
