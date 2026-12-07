import type { FastifyInstance } from 'fastify';
import { pairInputSchema, type PairResponse } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { deviceLabel, exchangePairingCode } from '../domain/pairing.ts';
import type { FailureLimiter } from '../rateLimit.ts';
import { participantChannel, type RoomHub } from '../realtime/hub.ts';
import { sendRateLimited, sendValidationError } from './errors.ts';

/**
 * `POST /api/pair`: trades a pairing code from a dashboard QR for a host
 * remote token or a re-linked taster token (DESIGN.md §3.5).
 */
export function registerPairRoutes(
  app: FastifyInstance,
  deps: { db: Db; hub: RoomHub; limiter: FailureLimiter; now?: () => number },
): void {
  app.post('/api/pair', async (request, reply) => {
    const retryAfter = deps.limiter.retryAfterMs(request.ip);
    if (retryAfter > 0) return sendRateLimited(reply, retryAfter);
    const body = pairInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);

    const now = new Date((deps.now ?? Date.now)());
    const result = exchangePairingCode(
      deps.db,
      body.data.code,
      deviceLabel(request.headers['user-agent']),
      now,
    );
    if (!result.ok) {
      if (result.error === 'PAIRING_EXPIRED') deps.limiter.recordFailure(request.ip);
      return reply
        .code(result.error === 'PAIRING_EXPIRED' ? 410 : 409)
        .send({ error: { code: result.error, message: result.error } });
    }

    const room = { name: result.room.name, status: result.room.status };
    let response: PairResponse;
    if (result.kind === 'HOST_REMOTE') {
      request.log.info({ code: result.room.code, remoteId: result.remoteId }, 'remote paired');
      response = {
        kind: 'HOST_REMOTE',
        roomCode: result.room.code,
        remoteToken: result.remoteToken,
        room,
      };
    } else {
      // The old device's token stopped working; tell it and drop its sockets.
      deps.hub.revoke(participantChannel(result.room.code, result.participantId), 'participant');
      request.log.info(
        { code: result.room.code, participantId: result.participantId },
        'taster re-linked',
      );
      response = {
        kind: 'RELINK',
        roomCode: result.room.code,
        participantId: result.participantId,
        participantToken: result.participantToken,
        room,
      };
    }
    deps.hub.broadcastHost(result.room.code);
    return reply.code(201).send(response);
  });
}
