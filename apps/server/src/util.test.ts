import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET } from '@beer/shared';
import { newId } from './ids.ts';
import { FailureLimiter } from './rateLimit.ts';
import { generateRoomCode, randomToken, safeEqual, sha256, tokenMatches } from './security.ts';

describe('newId', () => {
  it('is a 26-char Crockford base32 ULID', () => {
    expect(newId()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('sorts by creation time', () => {
    const ids = [3, 1, 2].map((t) => newId(1_700_000_000_000 + t));
    expect([...ids].sort()).toEqual([ids[1], ids[2], ids[0]]);
  });

  it('is unique', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId(0)));
    expect(ids.size).toBe(1000);
  });
});

describe('security helpers', () => {
  it('generates codes from the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) {
      expect(generateRoomCode()).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
    }
  });

  it('generates distinct url-safe tokens', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('compares secrets safely', () => {
    expect(safeEqual('humla', 'humla')).toBe(true);
    expect(safeEqual('humla', 'humlA')).toBe(false);
    expect(safeEqual('humla', 'humla-longer')).toBe(false);
    expect(tokenMatches('tok', sha256('tok'))).toBe(true);
    expect(tokenMatches('tok', sha256('other'))).toBe(false);
    expect(tokenMatches('tok', 'not-hex')).toBe(false);
  });
});

describe('FailureLimiter', () => {
  it('blocks a key after max failures until the window ends', () => {
    let now = 0;
    const limiter = new FailureLimiter({ max: 3, windowMs: 1000, now: () => now });
    for (let i = 0; i < 2; i++) limiter.recordFailure('ip');
    expect(limiter.retryAfterMs('ip')).toBe(0);
    limiter.recordFailure('ip');
    now = 400;
    expect(limiter.retryAfterMs('ip')).toBe(600);
    expect(limiter.retryAfterMs('other')).toBe(0);
    now = 1000;
    expect(limiter.retryAfterMs('ip')).toBe(0);
    limiter.recordFailure('ip');
    expect(limiter.retryAfterMs('ip')).toBe(0); // new window, count 1
  });
});
