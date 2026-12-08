import { and, eq } from 'drizzle-orm';
import {
  transition,
  type RoomCommand,
  type RoomMachineState,
  type TransitionContext,
  type TransitionResult,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import { beers, participants, rooms, rounds, scoreSheets, type RoomRow } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { listParticipants } from './participants.ts';
import { loadLineup, loadRounds, loadSheets, type Reader } from './queries.ts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Reads the facts the shared state machine needs (DESIGN.md §4). */
export function loadMachineState(db: Reader, room: RoomRow): RoomMachineState {
  const roundRows = loadRounds(db, room.id);
  const sheets = loadSheets(
    db,
    roundRows.map((r) => r.id),
  );
  return {
    status: room.status,
    orderMode: room.orderMode,
    lineup: loadLineup(db, room).map((b) => ({ id: b.id, skipped: b.skipped })),
    rounds: roundRows.map((r) => ({
      index: r.index,
      beerId: r.beerId,
      status: r.status,
      submittedBy: sheets.filter((s) => s.roundId === r.id).map((s) => s.participantId),
    })),
    currentRoundIndex: room.currentRoundIndex,
    participants: listParticipants(db, room.id).map((p) => ({
      id: p.id,
      removed: p.removedAt !== null,
    })),
  };
}

/** Writes a transition's new state and performs its effects. */
function persist(
  tx: Tx,
  room: RoomRow,
  before: RoomMachineState,
  after: RoomMachineState,
  effects: Extract<TransitionResult, { ok: true }>['effects'],
  now: Date,
): void {
  const at = now.toISOString();

  tx.update(rooms)
    .set({
      status: after.status,
      currentRoundIndex: after.currentRoundIndex,
      ...(before.status === 'LOBBY' && after.status === 'IN_PROGRESS' && { startedAt: at }),
      ...(before.status !== 'FINISHED' && after.status === 'FINISHED' && { finishedAt: at }),
    })
    .where(eq(rooms.id, room.id))
    .run();

  // The lineup is fixed (and possibly shuffled) at start; skips can change later.
  after.lineup.forEach((beer, position) => {
    tx.update(beers)
      .set({
        skipped: beer.skipped,
        ...(after.status !== 'LOBBY' && { tastingPosition: position }),
      })
      .where(and(eq(beers.id, beer.id), eq(beers.roomId, room.id)))
      .run();
  });

  for (const effect of effects) {
    if (effect.type === 'discardSheets') {
      const round = tx
        .select({ id: rounds.id })
        .from(rounds)
        .where(and(eq(rounds.roomId, room.id), eq(rounds.index, effect.roundIndex)))
        .get();
      if (round) tx.delete(scoreSheets).where(eq(scoreSheets.roundId, round.id)).run();
    }
  }

  const existing = new Map(loadRounds(tx, room.id).map((r) => [r.index, r]));
  for (const round of after.rounds) {
    const row = existing.get(round.index);
    if (!row) {
      tx.insert(rounds)
        .values({
          id: newId(now.getTime()),
          roomId: room.id,
          beerId: round.beerId,
          index: round.index,
          status: round.status,
          openedAt: at,
        })
        .run();
    } else if (row.status !== round.status) {
      tx.update(rounds)
        .set({
          status: round.status,
          ...(round.status === 'REVEALED' && { revealedAt: at }),
          ...(row.status === 'REVEALED' &&
            round.status === 'OPEN' && { reopenedCount: row.reopenedCount + 1 }),
        })
        .where(eq(rounds.id, row.id))
        .run();
    }
  }

  const removedBefore = new Set(before.participants.filter((p) => p.removed).map((p) => p.id));
  for (const p of after.participants) {
    if (p.removed && !removedBefore.has(p.id)) {
      tx.update(participants).set({ removedAt: at }).where(eq(participants.id, p.id)).run();
    }
  }
}

export type ApplyOptions = TransitionContext & {
  now: Date;
  /** Extra writes in the same transaction, after a successful transition. */
  alsoWrite?: (tx: Tx, state: RoomMachineState) => void;
};

/**
 * Loads, transitions and persists in one transaction, so concurrent host
 * devices can't interleave (DESIGN.md §4).
 */
export function applyCommand(
  db: Db,
  roomId: string,
  command: RoomCommand,
  options: ApplyOptions,
): TransitionResult {
  return db.transaction((tx) => {
    const room = tx.select().from(rooms).where(eq(rooms.id, roomId)).get();
    if (!room) return { ok: false, error: 'INVALID_STATE' } as const;
    const before = loadMachineState(tx, room);
    const result = transition(before, command, options);
    if (!result.ok) return result;
    if (result.changed) persist(tx, room, before, result.state, result.effects, options.now);
    options.alsoWrite?.(tx, result.state);
    tx.update(rooms)
      .set({ lastActivityAt: options.now.toISOString() })
      .where(eq(rooms.id, room.id))
      .run();
    return result;
  });
}
