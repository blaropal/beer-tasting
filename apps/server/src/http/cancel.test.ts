import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { roomStatusResponseSchema } from '@beer/shared';
import { rooms } from '../db/schema.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { client, createRoom, joinAs, listen, type TestClient } from '../test/sockets.ts';

let t: TestApp;
const clients: TestClient[] = [];

beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await t.close();
});

const cancel = (code: string, token?: string) =>
  t.app.inject({
    method: 'DELETE',
    url: `/api/rooms/${code}`,
    ...(token && { headers: { authorization: `Bearer ${token}` } }),
  });

function cancelledEvent(c: TestClient) {
  return new Promise<{ cancelled: boolean; disconnected: boolean }>((resolve) => {
    let cancelled = false;
    c.socket.on('roomCancelled', () => (cancelled = true));
    c.socket.on('disconnect', () => resolve({ cancelled, disconnected: true }));
  });
}

describe('DELETE /api/rooms/:code', () => {
  it('deletes the room and tells every connected device', async () => {
    const url = await listen(t);
    const { code, hostToken } = await createRoom(t);
    const anna = await joinAs(t, code, 'Anna');
    const host = client(url, { code, tokens: { host: hostToken } });
    const taster = client(url, { code, tokens: { participant: anna.participantToken } });
    clients.push(host, taster);
    await Promise.all([host.next(), taster.next()]);

    const events = [cancelledEvent(host), cancelledEvent(taster)];
    const res = await cancel(code, hostToken);
    expect(res.statusCode).toBe(204);
    expect(await Promise.all(events)).toEqual([
      { cancelled: true, disconnected: true },
      { cancelled: true, disconnected: true },
    ]);
    expect(findRoomByCode(t.db, code)).toBeUndefined();
    expect((await cancel(code, hostToken)).statusCode).toBe(404);
  });

  it('works in progress, but not for tasters, strangers or finished rooms', async () => {
    const { code, hostToken } = await createRoom(t);
    const anna = await joinAs(t, code, 'Anna');
    expect((await cancel(code)).statusCode).toBe(401);
    expect((await cancel(code, anna.participantToken)).statusCode).toBe(401);

    t.db.update(rooms).set({ status: 'FINISHED' }).where(eq(rooms.code, code)).run();
    const finished = await cancel(code, hostToken);
    expect(finished.statusCode).toBe(409);
    expect(finished.json().error.code).toBe('INVALID_STATE');

    t.db.update(rooms).set({ status: 'IN_PROGRESS' }).where(eq(rooms.code, code)).run();
    expect((await cancel(code, hostToken)).statusCode).toBe(204);
  });
});

describe('POST /api/rooms/status', () => {
  it('reports the status of rooms this device holds a token for, else GONE', async () => {
    const a = await createRoom(t);
    const b = await createRoom(t);
    const anna = await joinAs(t, b.code, 'Anna');
    const gone = await createRoom(t);
    await cancel(gone.code, gone.hostToken);
    t.db.update(rooms).set({ status: 'IN_PROGRESS' }).where(eq(rooms.code, b.code)).run();

    const res = await t.app.inject({
      method: 'POST',
      url: '/api/rooms/status',
      payload: {
        rooms: [
          { code: a.code, token: a.hostToken },
          { code: b.code.toLowerCase(), token: anna.participantToken },
          { code: gone.code, token: gone.hostToken },
          { code: a.code, token: b.hostToken }, // someone else's token
          { code: 'not a code', token: 'x' },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(roomStatusResponseSchema.parse(res.json()).rooms.map((r) => r.status)).toEqual([
      'LOBBY',
      'IN_PROGRESS',
      'GONE',
      'GONE',
      'GONE',
    ]);
  });

  it('rejects oversized requests', async () => {
    const rooms = Array.from({ length: 51 }, () => ({ code: 'ABCDEF', token: 'x' }));
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/rooms/status',
      payload: { rooms },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('room activity', () => {
  it('is stamped when the room is created', async () => {
    const { code } = await createRoom(t);
    expect(findRoomByCode(t.db, code)?.lastActivityAt).not.toBeNull();
  });
});
