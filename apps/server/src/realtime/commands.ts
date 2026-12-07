import { eq } from 'drizzle-orm';
import type { CommandAck, CommandName, CommandPayload, ErrorCode } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { participants, type RoomRow } from '../db/schema.ts';
import { findRoomByCode } from '../domain/rooms.ts';

export type CommandContext = {
  db: Db;
  /** Re-read at dispatch time so commands see the current status. */
  room: RoomRow;
  isHost: boolean;
  participantId: string | null;
  now: Date;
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

/** Command handlers available in this milestone (DESIGN.md §10.2). */
export const commandHandlers: CommandHandlers = {
  'host:removeParticipant': ({ db, room, now }, { participantId }) => {
    if (room.status === 'FINISHED') return fail('INVALID_STATE');
    const participant = db
      .select()
      .from(participants)
      .where(eq(participants.id, participantId))
      .get();
    if (!participant || participant.roomId !== room.id) return fail('UNKNOWN_PARTICIPANT');
    if (participant.removedAt !== null) return { ok: true, changed: false };
    db.update(participants)
      .set({ removedAt: now.toISOString() })
      .where(eq(participants.id, participantId))
      .run();
    return { ok: true, changed: true };
  },
};

export function reloadRoom(db: Db, code: string): RoomRow | undefined {
  return findRoomByCode(db, code);
}
