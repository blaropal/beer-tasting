import { eq } from 'drizzle-orm';
import type { BeerInput, CreateRoomInput, CriterionInput, UpdateRoomInput } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { beers, criteria, rooms, type RoomRow } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { generateRoomCode, hashPassword, randomToken, sha256 } from '../security.ts';

const MAX_CODE_ATTEMPTS = 10;

export type CreateRoomDeps = {
  now?: () => Date;
  generateCode?: () => string;
};

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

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

function insertCriteria(tx: Tx, roomId: string, list: CriterionInput[], now: Date) {
  tx.insert(criteria)
    .values(
      list.map((c, position) => ({
        id: newId(now.getTime()),
        roomId,
        name: c.name,
        weight: c.weight,
        position,
      })),
    )
    .run();
}

function insertBeers(tx: Tx, roomId: string, list: BeerInput[], now: Date) {
  tx.insert(beers)
    .values(
      list.map((b, configPosition) => ({ id: newId(now.getTime()), roomId, ...b, configPosition })),
    )
    .run();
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
            theme: input.theme,
            createdAt: now.toISOString(),
            lastActivityAt: now.toISOString(),
          })
          .run();
        insertCriteria(tx, roomId, input.criteria, now);
        insertBeers(tx, roomId, input.beers, now);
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

/**
 * Edits a room's setup while in LOBBY (DESIGN.md §3.1). Criteria and beer
 * lists are replaced wholesale; the password only changes when given.
 */
export async function updateRoom(
  db: Db,
  room: RoomRow,
  input: UpdateRoomInput,
  now: Date = new Date(),
): Promise<'INVALID_STATE' | 'OK'> {
  if (room.status !== 'LOBBY') return 'INVALID_STATE';
  const passwordHash =
    input.password === undefined ? undefined : await hashPassword(input.password);
  db.transaction((tx) => {
    const current = tx
      .select({ status: rooms.status })
      .from(rooms)
      .where(eq(rooms.id, room.id))
      .get();
    if (current?.status !== 'LOBBY') throw new Error('room left LOBBY during update');
    tx.update(rooms)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.orderMode !== undefined && { orderMode: input.orderMode }),
        ...(input.theme !== undefined && { theme: input.theme }),
        ...(passwordHash !== undefined && { passwordHash }),
      })
      .where(eq(rooms.id, room.id))
      .run();
    if (input.criteria) {
      tx.delete(criteria).where(eq(criteria.roomId, room.id)).run();
      insertCriteria(tx, room.id, input.criteria, now);
    }
    if (input.beers) {
      tx.delete(beers).where(eq(beers.roomId, room.id)).run();
      insertBeers(tx, room.id, input.beers, now);
    }
  });
  return 'OK';
}

export function findRoomByCode(db: Db, code: string): RoomRow | undefined {
  return db.select().from(rooms).where(eq(rooms.code, code)).get();
}
