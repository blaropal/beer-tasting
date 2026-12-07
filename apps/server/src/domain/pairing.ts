import { and, eq, isNull } from 'drizzle-orm';
import type { ErrorCode, PairingCodeResult } from '@beer/shared';
import type { Db } from '../db/client.ts';
import {
  hostRemotes,
  pairingCodes,
  participants,
  rooms,
  type HostRemoteRow,
  type RoomRow,
} from '../db/schema.ts';
import { newId } from '../ids.ts';
import { randomToken, sha256 } from '../security.ts';
import type { Reader } from './queries.ts';

/** Pairing codes live 2 minutes and work once (DESIGN.md §9.2). */
export const PAIRING_TTL_MS = 2 * 60_000;

export type PairingPurpose = 'HOST_REMOTE' | 'RELINK';

export function createPairingCode(
  db: Db,
  room: RoomRow,
  purpose: PairingPurpose,
  participantId: string | null,
  now: Date,
): PairingCodeResult | Extract<ErrorCode, 'UNKNOWN_PARTICIPANT' | 'PARTICIPANT_REMOVED'> {
  if (purpose === 'RELINK') {
    const participant = db
      .select()
      .from(participants)
      .where(and(eq(participants.id, participantId ?? ''), eq(participants.roomId, room.id)))
      .get();
    if (!participant) return 'UNKNOWN_PARTICIPANT';
    if (participant.removedAt !== null) return 'PARTICIPANT_REMOVED';
  }
  const code = randomToken();
  const expiresAt = new Date(now.getTime() + PAIRING_TTL_MS).toISOString();
  db.insert(pairingCodes)
    .values({
      id: newId(now.getTime()),
      roomId: room.id,
      purpose,
      participantId: purpose === 'RELINK' ? participantId : null,
      codeHash: sha256(code),
      expiresAt,
    })
    .run();
  return { code, expiresAt };
}

export type ExchangeResult =
  | { ok: true; kind: 'HOST_REMOTE'; room: RoomRow; remoteToken: string; remoteId: string }
  | { ok: true; kind: 'RELINK'; room: RoomRow; participantId: string; participantToken: string }
  | { ok: false; error: Extract<ErrorCode, 'PAIRING_EXPIRED' | 'PARTICIPANT_REMOVED'> };

/**
 * Trades a pairing code for a credential. A remote gets its own token; a
 * re-link replaces the taster's token, so the old device stops working.
 */
export function exchangePairingCode(
  db: Db,
  code: string,
  label: string,
  now: Date,
): ExchangeResult {
  return db.transaction((tx): ExchangeResult => {
    const row = tx
      .select()
      .from(pairingCodes)
      .where(eq(pairingCodes.codeHash, sha256(code)))
      .get();
    if (!row || row.usedAt !== null || row.expiresAt <= now.toISOString()) {
      return { ok: false, error: 'PAIRING_EXPIRED' };
    }
    const room = tx.select().from(rooms).where(eq(rooms.id, row.roomId)).get();
    if (!room) return { ok: false, error: 'PAIRING_EXPIRED' };
    tx.update(pairingCodes)
      .set({ usedAt: now.toISOString() })
      .where(eq(pairingCodes.id, row.id))
      .run();

    const token = randomToken();
    if (row.purpose === 'HOST_REMOTE') {
      const remoteId = newId(now.getTime());
      tx.insert(hostRemotes)
        .values({
          id: remoteId,
          roomId: room.id,
          tokenHash: sha256(token),
          label,
          createdAt: now.toISOString(),
        })
        .run();
      return { ok: true, kind: 'HOST_REMOTE', room, remoteToken: token, remoteId };
    }

    const participant = tx
      .select()
      .from(participants)
      .where(eq(participants.id, row.participantId ?? ''))
      .get();
    if (!participant || participant.removedAt !== null) {
      return { ok: false, error: 'PARTICIPANT_REMOVED' };
    }
    tx.update(participants)
      .set({ tokenHash: sha256(token) })
      .where(eq(participants.id, participant.id))
      .run();
    return {
      ok: true,
      kind: 'RELINK',
      room,
      participantId: participant.id,
      participantToken: token,
    };
  });
}

export function listRemotes(db: Reader, roomId: string): HostRemoteRow[] {
  return db
    .select()
    .from(hostRemotes)
    .where(and(eq(hostRemotes.roomId, roomId), isNull(hostRemotes.revokedAt)))
    .orderBy(hostRemotes.createdAt)
    .all();
}

export function findRemoteByToken(
  db: Reader,
  roomId: string,
  token: string,
): HostRemoteRow | undefined {
  return db
    .select()
    .from(hostRemotes)
    .where(
      and(
        eq(hostRemotes.roomId, roomId),
        eq(hostRemotes.tokenHash, sha256(token)),
        isNull(hostRemotes.revokedAt),
      ),
    )
    .get();
}

export function revokeRemote(
  db: Db,
  room: RoomRow,
  remoteId: string,
  now: Date,
): 'OK' | 'ALREADY' | 'UNKNOWN' {
  const remote = db
    .select()
    .from(hostRemotes)
    .where(and(eq(hostRemotes.id, remoteId), eq(hostRemotes.roomId, room.id)))
    .get();
  if (!remote) return 'UNKNOWN';
  if (remote.revokedAt !== null) return 'ALREADY';
  db.update(hostRemotes)
    .set({ revokedAt: now.toISOString() })
    .where(eq(hostRemotes.id, remoteId))
    .run();
  return 'OK';
}

export function touchRemote(db: Db, remoteId: string, now: Date): void {
  db.update(hostRemotes)
    .set({ lastSeenAt: now.toISOString() })
    .where(eq(hostRemotes.id, remoteId))
    .run();
}

/** A rough, privacy-friendly device hint for the dashboard's list of remotes. */
export function deviceLabel(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Device';
}
