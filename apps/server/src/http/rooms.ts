import type { FastifyInstance } from 'fastify';
import {
  createRoomInputSchema,
  roomCodeSchema,
  type CreateRoomResponse,
  type HostSnapshot,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import {
  createRoom,
  findRoomByCode,
  loadHostSnapshot,
  type CreateRoomDeps,
} from '../domain/rooms.ts';
import type { FailureLimiter } from '../rateLimit.ts';
import { isHost } from './auth.ts';
import { checkCreatorPasscode, passcodeFromHeader } from './creator.ts';
import { sendError, sendValidationError } from './errors.ts';

export type RoomRoutesDeps = {
  db: Db;
  creatorPasscode: string | undefined;
  passcodeLimiter: FailureLimiter;
  createRoomDeps?: CreateRoomDeps;
};

export function registerRoomRoutes(app: FastifyInstance, deps: RoomRoutesDeps): void {
  app.post('/api/rooms', async (request, reply) => {
    if (
      !checkCreatorPasscode(
        request,
        reply,
        deps.creatorPasscode,
        deps.passcodeLimiter,
        passcodeFromHeader(request),
      )
    ) {
      return reply;
    }
    const body = createRoomInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);

    const created = await createRoom(deps.db, body.data, deps.createRoomDeps);
    request.log.info({ code: created.code }, 'room created');
    const response: CreateRoomResponse = created;
    return reply.code(201).send(response);
  });

  app.get<{ Params: { code: string } }>('/api/rooms/:code/snapshot', async (request, reply) => {
    const code = roomCodeSchema.safeParse(request.params.code.toUpperCase());
    const room = code.success ? findRoomByCode(deps.db, code.data) : undefined;
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    // Taster snapshots arrive in milestone 4; for now only the host may read.
    if (!isHost(request, room)) return sendError(reply, 'UNAUTHORIZED', 'Host token required');
    const snapshot: HostSnapshot = loadHostSnapshot(deps.db, room);
    return snapshot;
  });
}
