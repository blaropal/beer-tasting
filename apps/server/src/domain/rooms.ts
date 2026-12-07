import { asc, eq } from 'drizzle-orm';
import type { BeerView, CreateRoomInput, HostSnapshot } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { beers, criteria, rooms, type BeerRow, type RoomRow } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { generateRoomCode, hashPassword, randomToken, sha256 } from '../security.ts';

const MAX_CODE_ATTEMPTS = 10;

export type CreateRoomDeps = {
  now?: () => Date;
  generateCode?: () => string;
};

/** True for a UNIQUE violation on rooms.code, also when wrapped by Drizzle. */
function isCodeCollision(err: unknown): boolean {
  for (let e: unknown = err; typeof e === 'object' && e !== null; e = (e as Error).cause) {
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (
      code === 'SQLITE_CONSTRAINT_UNIQUE' &&
      typeof message === 'string' &&
      message.includes('rooms.code')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Creates a room in LOBBY with its criteria and beers (DESIGN.md §3.1).
 * Returns the room code and the host token; the token is only ever stored
 * as a hash, so this is the one time it is available.
 */
export async function createRoom(
  db: Db,
  input: CreateRoomInput,
  deps: CreateRoomDeps = {},
): Promise<{ code: string; hostToken: string }> {
  const now = (deps.now ?? (() => new Date()))();
  const generateCode = deps.generateCode ?? generateRoomCode;
  const passwordHash = await hashPassword(input.password);
  const hostToken = randomToken();
  const roomId = newId(now.getTime());

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateCode();
    try {
      db.transaction((tx) => {
        tx.insert(rooms)
          .values({
            id: roomId,
            code,
            name: input.name,
            passwordHash,
            hostTokenHash: sha256(hostToken),
            orderMode: input.orderMode,
            createdAt: now.toISOString(),
          })
          .run();
        tx.insert(criteria)
          .values(
            input.criteria.map((c, position) => ({
              id: newId(now.getTime()),
              roomId,
              name: c.name,
              weight: c.weight,
              position,
            })),
          )
          .run();
        tx.insert(beers)
          .values(
            input.beers.map((b, configPosition) => ({
              id: newId(now.getTime()),
              roomId,
              ...b,
              configPosition,
            })),
          )
          .run();
      });
      return { code, hostToken };
    } catch (err) {
      // A code collision rolls back the transaction; try another code.
      if (isCodeCollision(err) && attempt < MAX_CODE_ATTEMPTS - 1) continue;
      throw err;
    }
  }
  throw new Error('unreachable');
}

export function findRoomByCode(db: Db, code: string): RoomRow | undefined {
  return db.select().from(rooms).where(eq(rooms.code, code)).get();
}

function toBeerView(row: BeerRow): BeerView {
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

export function loadHostSnapshot(db: Db, room: RoomRow): HostSnapshot {
  const criteriaRows = db
    .select()
    .from(criteria)
    .where(eq(criteria.roomId, room.id))
    .orderBy(asc(criteria.position))
    .all();
  const beerRows = db
    .select()
    .from(beers)
    .where(eq(beers.roomId, room.id))
    .orderBy(asc(beers.configPosition))
    .all();
  const started = room.status !== 'LOBBY';
  const ordered = started
    ? [...beerRows].sort((a, b) => (a.tastingPosition ?? 0) - (b.tastingPosition ?? 0))
    : beerRows;

  return {
    role: 'host',
    room: {
      code: room.code,
      name: room.name,
      status: room.status,
      orderMode: room.orderMode,
      createdAt: room.createdAt,
    },
    criteria: criteriaRows.map(({ id, name, weight, position }) => ({
      id,
      name,
      weight,
      position,
    })),
    beers: ordered.map(toBeerView),
  };
}
