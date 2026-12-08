import type { CommandName, CommandPayload, CreateRoomInput } from '@beer/shared';
import type { ParticipantRow, RoomRow } from '../db/schema.ts';
import { joinRoom } from '../domain/participants.ts';
import { loadCriteria } from '../domain/queries.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { commandHandlers } from '../realtime/commands.ts';
import { RoomHub } from '../realtime/hub.ts';
import type { TestApp } from './helpers.ts';
import { createRoom } from './sockets.ts';

export const manualBeer = (
  name: string,
  extra: Partial<CreateRoomInput['beers'][number]> = {},
) => ({
  source: 'MANUAL' as const,
  externalId: null,
  name,
  brewery: null,
  style: null,
  abv: null,
  volumeMl: null,
  country: null,
  ibu: null,
  description: null,
  imageUrl: null,
  ...extra,
});

export type PlayedTasting = {
  code: string;
  hostToken: string;
  room: () => RoomRow;
  tasters: ParticipantRow[];
  /** Participant tokens, in the same order as `tasters`. */
  tokens: string[];
};

/**
 * Plays a whole tasting through the real command handlers and finishes it.
 * `scores[beer][taster]` is a score given to every criterion (or a
 * per-criterion list); null means that taster skipped the beer. Use a MANUAL
 * room so beers are tasted in the given order.
 */
export async function playTasting(
  t: TestApp,
  input: CreateRoomInput,
  tasterNames: string[],
  scores: (number | number[] | null)[][],
  options: { comments?: boolean; clock?: () => Date } = {},
): Promise<PlayedTasting> {
  const { code, hostToken } = await createRoom(t, input);
  const room = () => findRoomByCode(t.db, code)!;
  const clock = options.clock ?? (() => new Date());
  const joins = tasterNames.map((displayName) => {
    const joined = joinRoom(t.db, room(), { password: input.password, displayName }, clock());
    if (!joined.ok) throw new Error(joined.error);
    return joined;
  });
  const tasters = joins.map((j) => j.participant);

  async function run<N extends CommandName>(
    name: N,
    payload: CommandPayload<N>,
    participantId: string | null = null,
  ) {
    const result = await commandHandlers[name]!(
      {
        db: t.db,
        hub: new RoomHub(t.db),
        room: room(),
        isHost: participantId === null,
        participantId,
        now: clock(),
      },
      payload,
    );
    if (!result.ok) throw new Error(`${name}: ${result.error.code}`);
  }

  const criteria = loadCriteria(t.db, room().id);
  await run('host:start', {});
  for (const [roundIndex, row] of scores.entries()) {
    for (const [i, value] of row.entries()) {
      if (value === null) continue;
      const values = Array.isArray(value) ? value : criteria.map(() => value);
      await run(
        'taster:submitSheet',
        {
          roundIndex,
          scores: Object.fromEntries(criteria.map((c, j) => [c.id, values[j]!])),
          note: options.comments ? `Comment by ${tasterNames[i]}` : null,
        },
        tasters[i]!.id,
      );
    }
    await run('host:reveal', { roundIndex, force: true });
    if (roundIndex < scores.length - 1) await run('host:nextBeer', { roundIndex });
  }
  await run('host:revealFinal', {});
  return { code, hostToken, room, tasters, tokens: joins.map((j) => j.token) };
}
