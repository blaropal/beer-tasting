import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { apiError, type ErrorCode } from '@beer/shared';

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  BAD_CREATOR_PASSCODE: 401,
  BAD_PASSWORD: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  ROOM_NOT_FOUND: 404,
  NAME_TAKEN: 409,
  ROOM_FULL: 409,
  ROOM_FINISHED: 409,
  PAIRING_EXPIRED: 410,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export function sendError(reply: FastifyReply, code: ErrorCode, message: string) {
  return reply.code(STATUS[code] ?? 409).send(apiError(code, message));
}

export function sendValidationError(reply: FastifyReply, error: z.ZodError) {
  return reply.code(400).send(
    apiError(
      'VALIDATION',
      'Invalid request',
      error.issues.map((i) => ({
        path: i.path.filter((p): p is string | number => typeof p !== 'symbol'),
        message: i.message,
      })),
    ),
  );
}

export function sendRateLimited(reply: FastifyReply, retryAfterMs: number) {
  reply.header('retry-after', Math.ceil(retryAfterMs / 1000));
  return sendError(reply, 'RATE_LIMITED', 'Too many failed attempts, try again later');
}
