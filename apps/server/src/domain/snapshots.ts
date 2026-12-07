import { asc, eq } from 'drizzle-orm';
import type { BeerView, HostSnapshot, RoomInfo, TasterSnapshot } from '@beer/shared';
import type { Db } from '../db/client.ts';
import {
  beers,
  criteria,
  type BeerRow,
  type CriterionRow,
  type ParticipantRow,
  type RoomRow,
} from '../db/schema.ts';
import { listParticipants } from './participants.ts';

/**
 * Role-filtered snapshots (DESIGN.md §7.2). This is a privacy boundary:
 * taster snapshots must never contain other tasters' scores or notes, and
 * no snapshot contains password or token hashes.
 */

export function toBeerView(row: BeerRow): BeerView {
  return {
    id: row.id,
    source: row.source,
    externalId: row.externalId,
    name: row.name,
    brewery: row.brewery,
    style: row.style,
    abv: row.abv,
    volumeMl: row.volumeMl,
    country: row.country,
    ibu: row.ibu,
    description: row.description,
    imageUrl: row.imageUrl,
    configPosition: row.configPosition,
    tastingPosition: row.tastingPosition,
    skipped: row.skipped,
  };
}

function roomInfo(room: RoomRow): RoomInfo {
  return {
    code: room.code,
    name: room.name,
    status: room.status,
    orderMode: room.orderMode,
    createdAt: room.createdAt,
  };
}

function loadCriteria(db: Db, roomId: string): CriterionRow[] {
  return db
    .select()
    .from(criteria)
    .where(eq(criteria.roomId, roomId))
    .orderBy(asc(criteria.position))
    .all();
}

/** Beers in configured order in LOBBY, tasting order once started. */
export function loadLineup(db: Db, room: RoomRow): BeerRow[] {
  const rows = db
    .select()
    .from(beers)
    .where(eq(beers.roomId, room.id))
    .orderBy(asc(beers.configPosition))
    .all();
  if (room.status === 'LOBBY') return rows;
  return [...rows].sort((a, b) => (a.tastingPosition ?? 0) - (b.tastingPosition ?? 0));
}

export function loadHostSnapshot(
  db: Db,
  room: RoomRow,
  isOnline: (participantId: string) => boolean = () => false,
): HostSnapshot {
  return {
    role: 'host',
    room: roomInfo(room),
    criteria: loadCriteria(db, room.id).map(({ id, name, weight, position }) => ({
      id,
      name,
      weight,
      position,
    })),
    beers: loadLineup(db, room).map(toBeerView),
    participants: listParticipants(db, room.id).map((p) => ({
      id: p.id,
      displayName: p.displayName,
      online: isOnline(p.id),
      removed: p.removedAt !== null,
      joinedAt: p.joinedAt,
    })),
  };
}

export function loadTasterSnapshot(db: Db, room: RoomRow, me: ParticipantRow): TasterSnapshot {
  return {
    role: 'taster',
    room: roomInfo(room),
    me: { id: me.id, displayName: me.displayName, removed: me.removedAt !== null },
    criteria: loadCriteria(db, room.id).map(({ id, name, weight, position }) => ({
      id,
      name,
      weight,
      position,
    })),
  };
}
