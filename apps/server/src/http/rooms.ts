import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createRoomInputSchema,
  isLocale,
  joinInputSchema,
  resultsInputSchema,
  roomCodeSchema,
  roomStatusInputSchema,
  updateRoomInputSchema,
  type CreateRoomResponse,
  type HostSnapshot,
  type JoinResponse,
  type ResultsSnapshot,
  type RoomStatusResponse,
  type TasterSnapshot,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import { eq } from 'drizzle-orm';
import { rooms, type RoomRow } from '../db/schema.ts';
import { findParticipantByToken, joinRoom, listParticipants } from '../domain/participants.ts';
import { loadCriteria } from '../domain/queries.ts';
import { computeResults } from '../domain/results.ts';
import { createRoom, findRoomByCode, updateRoom, type CreateRoomDeps } from '../domain/rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot } from '../domain/snapshots.ts';
import type { FailureLimiter } from '../rateLimit.ts';
import type { RoomHub } from '../realtime/hub.ts';
import { buildWorkbook, exportFileName, exportSheets } from '../export/workbook.ts';
import { verifyPassword } from '../security.ts';
import { bearerToken, hostTokenValid, isHost } from './auth.ts';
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

  /**
   * Cancel an unfinished tasting (DESIGN.md §3.7): the room and everything in
   * it is deleted, and connected devices are told and dropped.
   */
  app.delete<CodeParams>('/api/rooms/:code', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    if (!isHost(db, request, room)) return sendError(reply, 'UNAUTHORIZED', 'Host token required');
    if (room.status === 'FINISHED') {
      return sendError(reply, 'INVALID_STATE', 'Finished tastings are kept');
    }
    db.delete(rooms).where(eq(rooms.id, room.id)).run();
    request.log.info({ code: room.code }, 'room cancelled');
    hub.cancelled(room.code);
    return reply.code(204).send();
  });

  /**
   * Current status of the rooms in a device's "My tastings" list (DESIGN.md
   * §3.6). Each code must come with a token of that room, so this reveals
   * nothing about rooms the device was never part of.
   */
  app.post('/api/rooms/status', async (request, reply) => {
    const body = roomStatusInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);
    const response: RoomStatusResponse = {
      rooms: body.data.rooms.map(({ code, token }) => {
        const parsed = roomCodeSchema.safeParse(code.toUpperCase());
        const room = parsed.success ? findRoomByCode(db, parsed.data) : undefined;
        const member =
          room !== undefined &&
          (hostTokenValid(db, room, token) || !!findParticipantByToken(db, room.id, token));
        return { code, status: member ? room.status : 'GONE' };
      }),
    };
    return response;
  });

  /** Edit the setup while in LOBBY (host only). */
  app.patch<CodeParams>('/api/rooms/:code', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    if (!isHost(db, request, room)) return sendError(reply, 'UNAUTHORIZED', 'Host token required');
    const body = updateRoomInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);
    if ((await updateRoom(db, room, body.data, now())) === 'INVALID_STATE') {
      return sendError(reply, 'INVALID_STATE', 'The tasting has started; setup is locked');
    }
    hub.broadcast(room.code);
    const updated = findRoomByCode(db, room.code) as RoomRow;
    const snapshot: HostSnapshot = loadHostSnapshot(db, updated, hub);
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

  /**
   * Read-only results of a finished room (DESIGN.md §3.4): with the room
   * password, or a host or taster token of this room.
   */
  app.post<CodeParams>('/api/rooms/:code/results', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    const limiterKey = `${request.ip}:${room.code}`;

    const token = bearerToken(request);
    const hasToken =
      token !== null && (isHost(db, request, room) || !!findParticipantByToken(db, room.id, token));
    if (!hasToken) {
      const retryAfter = deps.passwordLimiter.retryAfterMs(limiterKey);
      if (retryAfter > 0) return sendRateLimited(reply, retryAfter);
      const body = resultsInputSchema.safeParse(request.body ?? {});
      if (!body.success) return sendValidationError(reply, body.error);
      if (!(await verifyPassword(room.passwordHash, body.data.password))) {
        deps.passwordLimiter.recordFailure(limiterKey);
        return sendError(reply, 'BAD_PASSWORD', 'Wrong password');
      }
    }
    if (room.status !== 'FINISHED') {
      return sendError(reply, 'INVALID_STATE', 'The tasting has not finished yet');
    }

    const { ranking, sheets, awards } = computeResults(db, room);
    const snapshot: ResultsSnapshot = {
      role: 'results',
      room: {
        code: room.code,
        name: room.name,
        status: room.status,
        orderMode: room.orderMode,
        createdAt: room.createdAt,
        sharedComments: room.sharedComments,
      },
      criteria: loadCriteria(db, room.id).map(({ id, name, weight, position }) => ({
        id,
        name,
        weight,
        position,
      })),
      participants: listParticipants(db, room.id).map((p) => ({
        id: p.id,
        displayName: p.displayName,
      })),
      results: { ranking, sheets, awards },
    };
    return snapshot;
  });

  /** The finished room's score data as an Excel file, host only (DESIGN.md §3.4). */
  app.get<CodeParams & { Querystring: { lang?: string } }>(
    '/api/rooms/:code/export.xlsx',
    async (request, reply) => {
      const room = roomFromParams(db, request);
      if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
      if (!isHost(db, request, room)) {
        return sendError(reply, 'UNAUTHORIZED', 'Host token required');
      }
      if (room.status !== 'FINISHED') {
        return sendError(reply, 'INVALID_STATE', 'The tasting has not finished yet');
      }
      const locale = isLocale(request.query.lang) ? request.query.lang : 'is';
      const file = await buildWorkbook(exportSheets(db, room, locale));
      return reply
        .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('content-disposition', `attachment; filename="${exportFileName(room)}"`)
        .header('cache-control', 'no-store')
        .send(file);
    },
  );

  /** Role-filtered snapshot for whichever token is presented (DESIGN.md §10.1). */
  app.get<CodeParams>('/api/rooms/:code/snapshot', async (request, reply) => {
    const room = roomFromParams(db, request);
    if (!room) return sendError(reply, 'ROOM_NOT_FOUND', 'Room not found');
    if (isHost(db, request, room)) {
      const snapshot: HostSnapshot = loadHostSnapshot(db, room, hub);
      return snapshot;
    }
    const token = bearerToken(request);
    const me = token ? findParticipantByToken(db, room.id, token) : undefined;
    if (!me) return sendError(reply, 'UNAUTHORIZED', 'Host or taster token required');
    const snapshot: TasterSnapshot = loadTasterSnapshot(db, room, me);
    return snapshot;
  });
}
