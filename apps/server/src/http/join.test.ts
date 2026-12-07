import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createRoomResponseSchema,
  hostSnapshotSchema,
  joinResponseSchema,
  MAX_PARTICIPANTS,
  tasterSnapshotSchema,
} from '@beer/shared';
import { participants, rooms } from '../db/schema.ts';
import { joinRoom } from '../domain/participants.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { createTestApp, validRoomInput, type TestApp } from '../test/helpers.ts';

let t: TestApp;
let code: string;
let hostToken: string;
let now: number;

beforeEach(async () => {
  now = 1_800_000_000_000;
  t = await createTestApp({}, { now: () => now });
  const res = await t.app.inject({ method: 'POST', url: '/api/rooms', payload: validRoomInput() });
  ({ code, hostToken } = createRoomResponseSchema.parse(res.json()));
});
afterEach(async () => {
  await t.close();
});

const join = (displayName: string, password = 'skal26', roomCode = code) =>
  t.app.inject({
    method: 'POST',
    url: `/api/rooms/${roomCode}/join`,
    payload: { password, displayName },
  });

const room = () => findRoomByCode(t.db, code)!;

describe('POST /api/rooms/:code/join', () => {
  it('adds a taster and returns a participant token', async () => {
    const res = await join('  Védís ');
    expect(res.statusCode).toBe(201);
    const body = joinResponseSchema.parse(res.json());
    expect(body.room).toEqual({ name: 'Jólabjórsmökkun 2026', status: 'LOBBY' });

    const row = t.db
      .select()
      .from(participants)
      .where(eq(participants.id, body.participantId))
      .get();
    expect(row).toMatchObject({ displayName: 'Védís', displayNameKey: 'védís', removedAt: null });
    expect(row?.tokenHash).not.toBe(body.participantToken);
  });

  it('works with a lower-case room code', async () => {
    expect((await join('Jón', 'skal26', code.toLowerCase())).statusCode).toBe(201);
  });

  it('rejects a wrong password, then rate-limits that room for this IP', async () => {
    const wrong = await join('Jón', 'nope');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ error: { code: 'BAD_PASSWORD' } });
    for (let i = 0; i < 9; i++) await join('Jón', 'nope');

    const limited = await join('Jón');
    expect(limited.statusCode).toBe(429);
    now += 60_001;
    expect((await join('Jón')).statusCode).toBe(201);
  });

  it('keeps display names unique among active tasters, ignoring case', async () => {
    const first = joinResponseSchema.parse((await join('Sigga')).json());
    const taken = await join('SIGGA');
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toMatchObject({ error: { code: 'NAME_TAKEN' } });

    // Once removed, the name is free again.
    t.db
      .update(participants)
      .set({ removedAt: new Date(now).toISOString() })
      .where(eq(participants.id, first.participantId))
      .run();
    expect((await join('Sigga')).statusCode).toBe(201);
  });

  it('refuses when the room is full', async () => {
    for (let i = 0; i < MAX_PARTICIPANTS; i++) {
      joinRoom(t.db, room(), { password: 'x', displayName: `Taster ${i}` });
    }
    const res = await join('One too many');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'ROOM_FULL' } });
  });

  it('refuses once the tasting is finished', async () => {
    t.db.update(rooms).set({ status: 'FINISHED' }).where(eq(rooms.code, code)).run();
    const res = await join('Late');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'ROOM_FINISHED' } });
  });

  it('validates the name and reports unknown rooms', async () => {
    expect((await join('   ')).statusCode).toBe(400);
    expect((await join('x'.repeat(25))).statusCode).toBe(400);
    expect((await join('Jón', 'skal26', 'ZZZZZZ')).statusCode).toBe(404);
  });
});

describe('GET /api/rooms/:code/snapshot', () => {
  it('gives tasters their own, filtered snapshot', async () => {
    await join('Jón');
    const { participantToken } = joinResponseSchema.parse((await join('Sigga')).json());
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${code}/snapshot`,
      headers: { authorization: `Bearer ${participantToken}` },
    });
    const snapshot = tasterSnapshotSchema.parse(res.json());
    expect(snapshot.me).toMatchObject({ displayName: 'Sigga', removed: false });
    expect(Object.keys(snapshot).sort()).toEqual([
      'criteria',
      'final',
      'me',
      'progress',
      'role',
      'room',
      'round',
    ]);
    expect(res.body).not.toContain('Jón');
  });

  it('lists participants for the host', async () => {
    await join('Jón');
    await join('Sigga');
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${code}/snapshot`,
      headers: { authorization: `Bearer ${hostToken}` },
    });
    const snapshot = hostSnapshotSchema.parse(res.json());
    expect(snapshot.participants.map((p) => [p.displayName, p.online, p.removed])).toEqual([
      ['Jón', false, false],
      ['Sigga', false, false],
    ]);
  });
});

describe('PATCH /api/rooms/:code', () => {
  const patch = (body: object, token = hostToken) =>
    t.app.inject({
      method: 'PATCH',
      url: `/api/rooms/${code}`,
      payload: body,
      headers: { authorization: `Bearer ${token}` },
    });

  it('replaces the setup and returns the new host snapshot', async () => {
    const res = await patch({
      name: 'Renamed',
      orderMode: 'MANUAL',
      criteria: [
        { name: 'Bragð', weight: 60 },
        { name: 'Ilmur', weight: 40 },
      ],
      beers: [{ source: 'MANUAL', name: 'Only beer' }],
    });
    expect(res.statusCode).toBe(200);
    const snapshot = hostSnapshotSchema.parse(res.json());
    expect(snapshot.room).toMatchObject({ name: 'Renamed', orderMode: 'MANUAL' });
    expect(snapshot.criteria.map((c) => [c.name, c.weight, c.position])).toEqual([
      ['Bragð', 60, 0],
      ['Ilmur', 40, 1],
    ]);
    expect(snapshot.beers.map((b) => b.name)).toEqual(['Only beer']);
  });

  it('only changes the password when one is given', async () => {
    await patch({ name: 'Same password' });
    expect((await join('Jón', 'skal26')).statusCode).toBe(201);
    await patch({ password: 'nytt-lykilord' });
    expect((await join('Sigga', 'skal26')).statusCode).toBe(401);
    expect((await join('Sigga', 'nytt-lykilord')).statusCode).toBe(201);
  });

  it('is host-only, validated, and locked once the tasting has started', async () => {
    const { participantToken } = joinResponseSchema.parse((await join('Jón')).json());
    expect((await patch({ name: 'x' }, participantToken)).statusCode).toBe(401);
    expect((await patch({ criteria: [{ name: 'A', weight: 50 }] })).statusCode).toBe(400);

    t.db.update(rooms).set({ status: 'IN_PROGRESS' }).where(eq(rooms.code, code)).run();
    const locked = await patch({ name: 'Too late' });
    expect(locked.statusCode).toBe(409);
    expect(locked.json()).toMatchObject({ error: { code: 'INVALID_STATE' } });
  });
});
