import { z } from 'zod';
import { TRANSITION_ERRORS } from './stateMachine.ts';

/**
 * API error codes (DESIGN.md §10.1). The client translates codes;
 * `message` is an English developer hint only.
 */
export const ERROR_CODES = [
  'NOT_FOUND',
  'VALIDATION',
  'RATE_LIMITED',
  'INTERNAL',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'ROOM_NOT_FOUND',
  'BAD_PASSWORD',
  'BAD_CREATOR_PASSCODE',
  'NAME_TAKEN',
  'ROOM_FINISHED',
  'PAIRING_EXPIRED',
  ...TRANSITION_ERRORS,
] as const;
export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** One field-level problem in a VALIDATION error. `message` may be a VALIDATION_CODES value. */
export const validationIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    issues: z.array(validationIssueSchema).optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export function apiError(code: ErrorCode, message: string, issues?: ValidationIssue[]): ApiError {
  return issues ? { error: { code, message, issues } } : { error: { code, message } };
}
