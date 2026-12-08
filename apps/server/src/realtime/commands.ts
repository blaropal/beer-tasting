import { and, eq } from 'drizzle-orm';
import {
  COMMENT_MAX,
  validateSheetScores,
  type CommandAck,
  type CommandName,
  type CommandPayload,
  type ErrorCode,
  type RoomCommand,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import { rounds, scores, scoreSheets, type RoomRow } from '../db/schema.ts';
import { applyCommand } from '../domain/machine.ts';
import { createPairingCode, revokeRemote } from '../domain/pairing.ts';
import { loadCriteria } from '../domain/queries.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { newId } from '../ids.ts';
import { remoteChannel, type RoomHub } from './hub.ts';

export type CommandContext = {
  db: Db;
  hub: RoomHub;
  /** Re-read at dispatch time so commands see the current status. */
  room: RoomRow;
  isHost: boolean;
  participantId: string | null;
  now: Date;
  shuffle?: <T>(items: readonly T[]) => T[];
};

export type CommandResult = CommandAck & { changed?: boolean };

export type CommandHandler<N extends CommandName> = (
  ctx: CommandContext,
  payload: CommandPayload<N>,
) => CommandResult | Promise<CommandResult>;

export type CommandHandlers = { [N in CommandName]?: CommandHandler<N> };

export const fail = (code: ErrorCode, message: string = code): CommandResult => ({
  ok: false,
  error: { code, message },
});

/** Runs a state-machine command and reports the outcome as an ack. */
function machine(ctx: CommandContext, command: RoomCommand): CommandResult {
  const result = applyCommand(ctx.db, ctx.room.id, command, {
    now: ctx.now,
    ...(ctx.shuffle && { shuffle: ctx.shuffle }),
  });
  return result.ok ? { ok: true, changed: result.changed } : fail(result.error);
}

/** Command handlers (DESIGN.md §10.2). */
export const commandHandlers: CommandHandlers = {
  /** A single-use, 2-minute code for a `/pair#c=…` QR link (DESIGN.md §3.5). */
  'host:createPairingCode': (ctx, payload) => {
    const result = createPairingCode(
      ctx.db,
      ctx.room,
      payload.purpose,
      payload.purpose === 'RELINK' ? payload.participantId : null,
      ctx.now,
    );
    if (typeof result === 'string') return fail(result);
    return { ok: true, changed: false, data: result };
  },
  'host:revokeRemote': (ctx, { remoteId }) => {
    const result = revokeRemote(ctx.db, ctx.room, remoteId, ctx.now);
    if (result === 'UNKNOWN') return fail('NOT_FOUND', 'Unknown remote');
    if (result === 'OK') ctx.hub.revoke(remoteChannel(ctx.room.code, remoteId), 'remote');
    return { ok: true, changed: result === 'OK' };
  },
  'host:start': (ctx) => machine(ctx, { type: 'start' }),
  'host:reveal': (ctx, { roundIndex, force }) =>
    machine(ctx, { type: 'reveal', roundIndex, force }),
  'host:reopen': (ctx, { roundIndex }) => machine(ctx, { type: 'reopen', roundIndex }),
  'host:nextBeer': (ctx, { roundIndex }) => machine(ctx, { type: 'nextBeer', roundIndex }),
  'host:skipUpcoming': (ctx, { beerId }) => machine(ctx, { type: 'skipUpcoming', beerId }),
  'host:skipCurrent': (ctx, { roundIndex }) => machine(ctx, { type: 'skipCurrent', roundIndex }),
  'host:endTasting': (ctx, { roundIndex }) => machine(ctx, { type: 'endTasting', roundIndex }),
  'host:revealFinal': (ctx) => machine(ctx, { type: 'revealFinal' }),
  'host:removeParticipant': (ctx, { participantId }) =>
    machine(ctx, { type: 'removeParticipant', participantId }),

  /** Create or replace this taster's sheet while the round is open (DESIGN.md §3.3). */
  'taster:submitSheet': (ctx, { roundIndex, scores: values, note }) => {
    const participantId = ctx.participantId as string;
    const criterionIds = loadCriteria(ctx.db, ctx.room.id).map((c) => c.id);
    const issues = validateSheetScores(values, criterionIds);
    if (issues.length > 0) {
      return fail('VALIDATION', issues.map((i) => `${i.code}:${i.criterionId}`).join(', '));
    }
    if (ctx.room.sharedComments && note !== null && note.length > COMMENT_MAX) {
      return fail('VALIDATION', `comment:max:${COMMENT_MAX}`);
    }
    const at = ctx.now.toISOString();
    const result = applyCommand(
      ctx.db,
      ctx.room.id,
      { type: 'submitSheet', participantId, roundIndex },
      {
        now: ctx.now,
        alsoWrite: (tx) => {
          const round = tx
            .select({ id: rounds.id })
            .from(rounds)
            .where(and(eq(rounds.roomId, ctx.room.id), eq(rounds.index, roundIndex)))
            .get();
          if (!round) throw new Error('round vanished');
          const existing = tx
            .select({ id: scoreSheets.id })
            .from(scoreSheets)
            .where(
              and(eq(scoreSheets.roundId, round.id), eq(scoreSheets.participantId, participantId)),
            )
            .get();
          let sheetId: string;
          if (existing) {
            sheetId = existing.id;
            tx.update(scoreSheets)
              .set({ note, updatedAt: at })
              .where(eq(scoreSheets.id, sheetId))
              .run();
            tx.delete(scores).where(eq(scores.sheetId, sheetId)).run();
          } else {
            sheetId = newId(ctx.now.getTime());
            tx.insert(scoreSheets)
              .values({
                id: sheetId,
                roundId: round.id,
                participantId,
                note,
                submittedAt: at,
                updatedAt: at,
              })
              .run();
          }
          tx.insert(scores)
            .values(
              Object.entries(values).map(([criterionId, value]) => ({
                sheetId,
                criterionId,
                value,
              })),
            )
            .run();
        },
      },
    );
    // The sheet's contents changed even when the machine state didn't.
    return result.ok ? { ok: true, changed: true } : fail(result.error);
  },
};

export function reloadRoom(db: Db, code: string): RoomRow | undefined {
  return findRoomByCode(db, code);
}
