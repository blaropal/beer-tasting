import { z } from 'zod';

/**
 * API error codes (DESIGN.md §10.1). The client translates codes;
 * `message` is an English developer hint only. Extend as features land.
 */
export const ERROR_CODES = ['NOT_FOUND', 'VALIDATION', 'RATE_LIMITED', 'INTERNAL'] as const;
export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export function apiError(code: ErrorCode, message: string): ApiError {
  return { error: { code, message } };
}
