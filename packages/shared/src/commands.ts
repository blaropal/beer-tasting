import { z } from 'zod';
import { scoreSheetInputSchema } from './schemas.ts';

/**
 * Socket.IO command payloads (DESIGN.md §10.2). Every host command that acts
 * on a round carries the `roundIndex` it was issued against, so stale or
 * repeated clicks are rejected instead of skipping a beer.
 */

const roundIndex = z.number().int().min(0);
const id = z.string().min(1).max(64);

export const hostCommandSchemas = {
  'host:start': z.object({}),
  'host:reveal': z.object({ roundIndex, force: z.boolean() }),
  'host:reopen': z.object({ roundIndex }),
  'host:nextBeer': z.object({ roundIndex }),
  'host:skipUpcoming': z.object({ beerId: id }),
  'host:skipCurrent': z.object({ roundIndex }),
  'host:endTasting': z.object({ roundIndex }),
  'host:revealFinal': z.object({}),
  'host:removeParticipant': z.object({ participantId: id }),
  'host:createPairingCode': z.discriminatedUnion('purpose', [
    z.object({ purpose: z.literal('HOST_REMOTE') }),
    z.object({ purpose: z.literal('RELINK'), participantId: id }),
  ]),
  'host:revokeRemote': z.object({ remoteId: id }),
} as const;

export const tasterCommandSchemas = {
  'taster:submitSheet': scoreSheetInputSchema,
} as const;

export const commandSchemas = { ...hostCommandSchemas, ...tasterCommandSchemas } as const;

export type HostCommandName = keyof typeof hostCommandSchemas;
export type TasterCommandName = keyof typeof tasterCommandSchemas;
export type CommandName = keyof typeof commandSchemas;
export type CommandPayload<N extends CommandName> = z.infer<(typeof commandSchemas)[N]>;

export function isHostCommand(name: string): name is HostCommandName {
  return Object.hasOwn(hostCommandSchemas, name);
}
