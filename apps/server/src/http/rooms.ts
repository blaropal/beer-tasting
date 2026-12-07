import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createRoomInputSchema,
  joinInputSchema,
  roomCodeSchema,
  updateRoomInputSchema,
  type CreateRoomResponse,
  type HostSnapshot,
  type JoinResponse,
  type TasterSnapshot,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import type { RoomRow } from '../db/schema.ts';
import { findParticipantByToken, joinRoom } from '../domain/participants.ts';
import { createRoom, findRoomByCode, updateRoom, type CreateRoomDeps } from '../domain/rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot } from '../domain/snapshots.ts';
import type { FailureLimiter } from '../rateLimit.ts';
import type { RoomHub } from '../realtime/hub.ts';
import { verifyPassword } from '../security.ts';
import { bearerToken, isHost } from './auth.ts';
import { checkCreatorPasscode, passcodeFromHeader } from './creator.ts';
import { sendError, sendRateLimited, sendValidationError } from './errors.ts';

export type RoomRoutesDeps = {
  db: Db;
  hub: RoomHub;
  creatorPasscode: string | undefined;
  passcodeLimiter: FailureLimiter;
  /** Wrong room passwords, keyed per IP and room (DESIGN.md §9.3). */
  passwordLimiter: FailureLimiter;
  createRoomDeps?: CreateRoomDeps;
  now?: () => number;
};

type CodeParams = { Params: { code: string } };

function roomFromParams(db: Db, request: FastifyRequest<CodeParams>): RoomRow | undefined {
  const code = roomCodeSchema.safeParse(request.params.code.toUpperCase());
  return code.success ? findRoomByCode(db, code.data) : undefined;
}

export function registerRoomRoutes(app: FastifyInstance, deps: RoomRoutesDeps): void {
  const { db, hub } = deps;
  const now = () => new Date((deps.now ?? Date.now)());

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

    const created = await createRoom(db, body.data, deps.createRoomDeps);
    request.log.info({ code: created.code }, 'room created');
    const response: CreateRoomResponse = created;
    return reply.code(201).send(response);
  });

  /** Edit the setup while in LOBBY (host only). */
  app.patch<CodeParams>('/api/rooms/:code', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    if (!isHost(request, room)) return sendError(reply, 'UNAUTHORIZED', 'Host token required');
    const body = updateRoomInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);
    if ((await updateRoom(db, room, body.data, now())) === 'INVALID_STATE') {
      return sendError(reply, 'INVALID_STATE', 'The tasting has started; setup is locked');
    }
    hub.broadcast(room.code);
    const updated = findRoomByCode(db, room.code) as RoomRow;
    const snapshot: HostSnapshot = loadHostSnapshot(db, updated, hub.isOnline);
    return snapshot;
  });

  app.post<CodeParams>('/api/rooms/:code/join', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    const limiterKey = `${request.ip}:${room.code}`;
    const retryAfter = deps.passwordLimiter.retryAfterMs(limiterKey);
    if (retryAfter > 0) return sendRateLimited(reply, retryAfter);

    const body = joinInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);
    if (!(await verifyPassword(room.passwordHash, body.data.password))) {
      deps.passwordLimiter.recordFailure(limiterKey);
      return sendError(reply, 'BAD_PASSWORD', 'Wrong password');
    }

    const result = joinRoom(db, room, body.data, now());
    if (!result.ok) return sendError(reply, result.error, result.error);
    request.log.info({ code: room.code, participantId: result.participant.id }, 'taster joined');
    hub.broadcast(room.code);
    const response: JoinResponse = {
      participantId: result.participant.id,
      participantToken: result.token,
      room: { name: room.name, status: room.status },
    };
    return reply.code(201).send(response);
  });

  /** Role-filtered snapshot for whichever token is presented (DESIGN.md §10.1). */
  app.get<CodeParams>('/api/rooms/:code/snapshot', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    if (isHost(request, room)) {
      const snapshot: HostSnapshot = loadHostSnapshot(db, room, hub.isOnline);
      return snapshot;
    }
    const token = bearerToken(request);
    const me = token ? findParticipantByToken(db, room.id, token) : undefined;
    if (!me) return sendError(reply, 'UNAUTHORIZED', 'Host or taster token required');
    const snapshot: TasterSnapshot = loadTasterSnapshot(db, room, me);
    return snapshot;
  });
}
