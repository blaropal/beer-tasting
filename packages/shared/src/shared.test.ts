import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, isLocale, roomCodeSchema, apiError, apiErrorSchema } from './index.ts';

describe('locales', () => {
  it('defaults to Icelandic', () => {
    expect(DEFAULT_LOCALE).toBe('is');
  });

  it('recognises supported locales only', () => {
    expect(isLocale('is')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('de')).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe('roomCodeSchema', () => {
  it('accepts codes from the unambiguous alphabet', () => {
    expect(roomCodeSchema.safeParse('K7QF2M').success).toBe(true);
  });

  it.each(['K7QF2', 'K7QF2MX', 'K7QF2O', 'k7qf2m', 'K7QF1M'])('rejects %s', (code) => {
    expect(roomCodeSchema.safeParse(code).success).toBe(false);
  });
});

describe('apiError', () => {
  it('builds the uniform error shape', () => {
    const body = apiError('NOT_FOUND', 'nope');
    expect(apiErrorSchema.parse(body)).toEqual({ error: { code: 'NOT_FOUND', message: 'nope' } });
  });
});
