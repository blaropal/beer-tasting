import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CREATOR_PASSCODE_HEADER, verifyPasscodeInputSchema, type CreatorInfo } from '@beer/shared';
import type { FailureLimiter } from '../rateLimit.ts';
import { safeEqual } from '../security.ts';
import { sendError, sendRateLimited, sendValidationError } from './errors.ts';

/**
 * Checks the creator passcode gate (DESIGN.md §9.1). Returns true when the
 * request may proceed; otherwise it has already replied.
 */
export function checkCreatorPasscode(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string | undefined,
  limiter: FailureLimiter,
  supplied: string | undefined,
): boolean {
  if (expected === undefined) return true;
  const retryAfter = limiter.retryAfterMs(request.ip);
  if (retryAfter > 0) {
    void sendRateLimited(reply, retryAfter);
    return false;
  }
  if (supplied === undefined || !safeEqual(supplied, expected)) {
    limiter.recordFailure(request.ip);
    void sendError(reply, 'BAD_CREATOR_PASSCODE', 'Missing or wrong creator passcode');
    return false;
  }
  return true;
}

export function passcodeFromHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CREATOR_PASSCODE_HEADER];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function registerCreatorRoutes(
  app: FastifyInstance,
  deps: { creatorPasscode: string | undefined; passcodeLimiter: FailureLimiter },
): void {
  app.get('/api/creator', async (): Promise<CreatorInfo> => ({
    passcodeRequired: deps.creatorPasscode !== undefined,
  }));

  /** Lets the create page check a passcode before the host fills in the wizard. */
  app.post('/api/creator/verify', async (request, reply) => {
    const body = verifyPasscodeInputSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error);
    if (
      !checkCreatorPasscode(
        request,
        reply,
        deps.creatorPasscode,
        deps.passcodeLimiter,
        body.data.passcode,
      )
    ) {
      return reply;
    }
    return reply.code(204).send();
  });
}
