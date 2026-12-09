import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createRoomResponseSchema,
  hostSnapshotSchema,
  ROOM_CODE_ALPHABET,
  VALIDATION_CODES,
} from '@beer/shared';
import { beers, criteria, rooms } from '../db/schema.ts';
import { sha256, verifyPassword } from '../security.ts';
import { createTestApp, validRoomInput, type TestApp } from '../test/helpers.ts';

let t: TestApp;
afterEach(async () => {
  await t.close();
});

async function createRoom(body: unknown = validRoomInput(), headers: Record<string, string> = {}) {
  return t.app.inject({ method: 'POST', url: '/api/rooms', payload: body as object, headers });
}

describe('POST /api/rooms', () => {
  it('creates a room in LOBBY and returns its code and host token once', async () => {
    t = await createTestApp();
    const res = await createRoom();
    expect(res.statusCode).toBe(201);
    const { code, hostToken } = createRoomResponseSchema.parse(res.json());
    expect(code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{6}$`));
    expect(hostToken.length).toBeGreaterThanOrEqual(43);

    const room = t.db.select().from(rooms).where(eq(rooms.code, code)).get()!;
    expect(room).toMatchObject({
      name: 'Jólabjórsmökkun 2026',
      status: 'LOBBY',
      orderMode: 'RANDOM',
      theme: 'CHRISTMAS',
    });
    // Only hashes are stored.
    expect(room.hostTokenHash).toBe(sha256(hostToken));
    expect(room.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(room.passwordHash, 'skal26')).toBe(true);
    expect(await verifyPassword(room.passwordHash, 'wrong')).toBe(false);

    const criteriaRows = t.db.select().from(criteria).where(eq(criteria.roomId, room.id)).all();
    expect(
      criteriaRows.sort((a, b) => a.position - b.position).map((c) => [c.name, c.weight]),
    ).toEqual([
      ['Útlit', 10],
      ['Ilmur', 25],
      ['Bragð', 40],
      ['Munnáferð', 10],
      ['Heildarmat', 15],
    ]);
    const beerRows = t.db.select().from(beers).where(eq(beers.roomId, room.id)).all();
    expect(beerRows.sort((a, b) => a.configPosition - b.configPosition).map((b) => b.name)).toEqual(
      ['Úlfur IPA', 'Heimabrugg'],
    );
  });

  it('retries with a new code when the generated code is taken', async () => {
    const codes = ['AAAAAA', 'AAAAAA', 'BBBBBB'];
    t = await createTestApp({}, { createRoomDeps: { generateCode: () => codes.shift()! } });
    expect(createRoomResponseSchema.parse((await createRoom()).json()).code).toBe('AAAAAA');
    expect(createRoomResponseSchema.parse((await createRoom()).json()).code).toBe('BBBBBB');
    expect(t.db.select().from(rooms).all()).toHaveLength(2);
  });

  it('rejects invalid input with field-level issues and stores nothing', async () => {
    t = await createTestApp();
    const input = validRoomInput();
    input.criteria[4]!.weight = 10; // sums to 95
    const res = await createRoom(input);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      error: {
        code: 'VALIDATION',
        issues: [{ path: ['criteria'], message: VALIDATION_CODES.weightsMustSumTo100 }],
      },
    });
    expect(t.db.select().from(rooms).all()).toEqual([]);
  });

  it('rejects a non-JSON body', async () => {
    t = await createTestApp();
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: 'nope',
      headers: { 'content-type': 'text/plain' },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(res.json()).toHaveProperty('error.code');
  });
});

describe('creator passcode gate', () => {
  it('is open when no passcode is configured', async () => {
    t = await createTestApp();
    expect((await t.app.inject({ method: 'GET', url: '/api/creator' })).json()).toEqual({
      passcodeRequired: false,
    });
    expect((await createRoom()).statusCode).toBe(201);
  });

  it('requires the passcode header when configured', async () => {
    t = await createTestApp({ CREATOR_PASSCODE: 'humla' });
    expect((await t.app.inject({ method: 'GET', url: '/api/creator' })).json()).toEqual({
      passcodeRequired: true,
    });

    const missing = await createRoom();
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toMatchObject({ error: { code: 'BAD_CREATOR_PASSCODE' } });
    expect((await createRoom(undefined, { 'x-creator-passcode': 'wrong' })).statusCode).toBe(401);
    expect((await createRoom(undefined, { 'x-creator-passcode': 'humla' })).statusCode).toBe(201);
  });

  it('checks the passcode before validating the body', async () => {
    t = await createTestApp({ CREATOR_PASSCODE: 'humla' });
    const res = await createRoom({});
    expect(res.json()).toMatchObject({ error: { code: 'BAD_CREATOR_PASSCODE' } });
  });

  it('verifies a passcode without creating anything', async () => {
    t = await createTestApp({ CREATOR_PASSCODE: 'humla' });
    const verify = (passcode: string) =>
      t.app.inject({ method: 'POST', url: '/api/creator/verify', payload: { passcode } });
    expect((await verify('humla')).statusCode).toBe(204);
    expect((await verify('nope')).statusCode).toBe(401);
    expect(t.db.select().from(rooms).all()).toEqual([]);
  });

  it('rate-limits after 5 wrong attempts per minute, across both endpoints', async () => {
    let now = 1_000_000;
    t = await createTestApp({ CREATOR_PASSCODE: 'humla' }, { now: () => now });
    const verify = (passcode: string) =>
      t.app.inject({ method: 'POST', url: '/api/creator/verify', payload: { passcode } });

    for (let i = 0; i < 4; i++) expect((await verify('nope')).statusCode).toBe(401);
    expect((await createRoom(undefined, { 'x-creator-passcode': 'nope' })).statusCode).toBe(401);

    const limited = await verify('humla'); // even the right one is blocked now
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    now += 60_001;
    expect((await verify('humla')).statusCode).toBe(204);
  });
});

describe('GET /api/rooms/:code/snapshot', () => {
  async function setupRoom() {
    t = await createTestApp();
    return createRoomResponseSchema.parse((await createRoom()).json());
  }

  it('returns the room setup to the host', async () => {
    const { code, hostToken } = await setupRoom();
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${code}/snapshot`,
      headers: { authorization: `Bearer ${hostToken}` },
    });
    expect(res.statusCode).toBe(200);
    const snapshot = hostSnapshotSchema.parse(res.json());
    expect(snapshot.room).toMatchObject({ code, name: 'Jólabjórsmökkun 2026', status: 'LOBBY' });
    expect(snapshot.criteria.map((c) => c.name)).toEqual([
      'Útlit',
      'Ilmur',
      'Bragð',
      'Munnáferð',
      'Heildarmat',
    ]);
    expect(snapshot.beers.map((b) => [b.name, b.configPosition, b.skipped])).toEqual([
      ['Úlfur IPA', 0, false],
      ['Heimabrugg', 1, false],
    ]);
    // Secrets never leave the server.
    expect(res.body).not.toMatch(/argon2|password|hostToken/i);
  });

  it('accepts a lower-case code', async () => {
    const { code, hostToken } = await setupRoom();
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${code.toLowerCase()}/snapshot`,
      headers: { authorization: `Bearer ${hostToken}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it('requires the host token', async () => {
    const { code } = await setupRoom();
    for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: 'Basic x' }]) {
      const res = await t.app.inject({
        method: 'GET',
        url: `/api/rooms/${code}/snapshot`,
        headers,
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    }
  });

  it('returns ROOM_NOT_FOUND for unknown or malformed codes', async () => {
    const { hostToken } = await setupRoom();
    for (const code of ['ZZZZZZ', 'nope', 'K7QF2M0']) {
      const res = await t.app.inject({
        method: 'GET',
        url: `/api/rooms/${code}/snapshot`,
        headers: { authorization: `Bearer ${hostToken}` },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: { code: 'ROOM_NOT_FOUND' } });
    }
  });
});
