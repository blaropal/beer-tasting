import type { TFunction } from 'i18next';
import { ApiRequestError } from './api.ts';

const TRANSLATED = [
  'RATE_LIMITED',
  'BAD_CREATOR_PASSCODE',
  'ROOM_NOT_FOUND',
  'BAD_PASSWORD',
  'NAME_TAKEN',
  'ROOM_FULL',
  'ROOM_FINISHED',
  'INVALID_STATE',
  'ROUND_NOT_OPEN',
  'ROUND_MISMATCH',
  'NO_SUBMISSIONS',
  'NOT_ALL_SUBMITTED',
  'NO_PARTICIPANTS',
  'PARTICIPANT_REMOVED',
  'PAIRING_EXPIRED',
  'BEER_NOT_UPCOMING',
  'CURRENT_ROUND_OPEN',
] as const;
type TranslatedCode = (typeof TRANSLATED)[number];

function isTranslated(code: string | null): code is TranslatedCode {
  return code !== null && (TRANSLATED as readonly string[]).includes(code);
}

/** A user-facing message for any thrown error, or a failed command's error. */
export function errorMessage(t: TFunction, err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.status === 0) return t('errors.network');
    if (isTranslated(err.code)) return t(`errors.${err.code}`);
    return t('errors.generic');
  }
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code: unknown }).code;
    if (typeof code === 'string' && isTranslated(code)) return t(`errors.${code}`);
  }
  return t('errors.generic');
}

const VALIDATION_MESSAGES = [
  'WEIGHTS_MUST_SUM_TO_100',
  'DUPLICATE_CRITERION_NAME',
  'DUPLICATE_CATALOG_BEER',
] as const;

/** Translates a shared VALIDATION_CODES message, if it is one we know. */
export function validationMessage(t: TFunction, message: string): string | null {
  return (VALIDATION_MESSAGES as readonly string[]).includes(message)
    ? t(`validation.${message as (typeof VALIDATION_MESSAGES)[number]}`)
    : null;
}
