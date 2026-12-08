import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  resultsSnapshotSchema,
  type CommandName,
  type CommandPayload,
  type CreateRoomInput,
} from '@beer/shared';
import { rooms, type ParticipantRow, type RoomRow } from '../db/schema.ts';
import { commandHandlers } from '../realtime/commands.ts';
import { RoomHub } from '../realtime/hub.ts';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { createRoom } from '../test/sockets.ts';
import { joinRoom } from './participants.ts';
import { loadCriteria } from './queries.ts';
import { findRoomByCode } from './rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot } from './snapshots.ts';

const beer = (name: string) => ({
  source: 'MANUAL' as const,
  externalId: null,
  name,
  brewery: `${name} brewery`,
  style: null,
  abv: null,
  volumeMl: null,
  country: null,
  ibu: null,
  description: null,
  imageUrl: null,
});

const input: CreateRoomInput = {
  name: 'Úrslit',
  password: 'skal26',
  orderMode: 'MANUAL',
  criteria: [
    { name: 'Bragð', weight: 50 },
    { name: 'Ilmur', weight: 50 },
  ],
  beers: ['A', 'B', 'C', 'D'].map(beer),
};

let t: TestApp;
let code: string;
let hostToken: string;
let jon: ParticipantRow;
let jonToken: string;
let sigga: ParticipantRow;

const room = (): RoomRow => findRoomByCode(t.db, code)!;

async function run<N extends CommandName>(
  name: N,
  payload: CommandPayload<N>,
  participantId: string | null = null,
) {
  const handler = commandHandlers[name]!;
  const result = await handler(
    {
      db: t.db,
      hub: new RoomHub(t.db),
      room: room(),
      isHost: participantId === null,
      participantId,
      now: new Date(),
    },
    payload,
  );
  if (!result.ok) throw new Error(`${name}: ${result.error.code}`);
}

async function score(p: ParticipantRow, roundIndex: number, value: number, note?: string) {
  const [taste, aroma] = loadCriteria(t.db, room().id);
  await run(
    'taster:submitSheet',
    {
      roundIndex,
      scores: { [taste!.id]: value, [aroma!.id]: value },
      note: note ?? null,
    },
    p.id,
  );
}

/** A: 8/9 → 8.5, B: 7/7 → 7, C: 6/8 → 7 (ties B), D skipped. */
async function playToTheEnd() {
  await run('host:start', {});
  await run('host:skipUpcoming', { beerId: loadHostSnapshot(t.db, room()).beers[3]!.id });
  const plan: [number, number][] = [
    [8, 9],
    [7, 7],
    [6, 8],
  ];
  for (const [i, [j, s]] of plan.entries()) {
    await score(jon, i, j, `Jón on ${i}`);
    await score(sigga, i, s, `Sigga on ${i}`);
    await run('host:reveal', { roundIndex: i, force: false });
    if (i < 2) await run('host:nextBeer', { roundIndex: i });
  }
  await run('host:revealFinal', {});
}

beforeEach(async () => {
  t = await createTestApp();
  ({ code, hostToken } = await createRoom(t, input));
  const j = joinRoom(t.db, room(), { password: 'x', displayName: 'Jón' });
  const s = joinRoom(t.db, room(), { password: 'x', displayName: 'Sigga' });
  if (!j.ok || !s.ok) throw new Error('join failed');
  jon = j.participant;
  jonToken = j.token;
  sigga = s.participant;
});
afterEach(async () => {
  await t.close();
});

describe('final results', () => {
  it('ranks revealed beers with shared ranks for ties and leaves skipped beers out', async () => {
    await playToTheEnd();
    const snapshot = loadHostSnapshot(t.db, room());
    expect(snapshot.room.status).toBe('FINISHED');
    expect(snapshot.results?.ranking.map((r) => [r.name, r.rank, r.score])).toEqual([
      ['A', 1, 8.5],
      ['B', 2, 7],
      ['C', 2, 7],
    ]);
    expect(snapshot.results?.ranking[0]).toMatchObject({ brewery: 'A brewery', sheetCount: 2 });
    expect(snapshot.results?.sheets[0]?.sheets.map((s) => s.total)).toEqual([8, 9]);
    // Shared comments travel with the revealed sheets.
    expect(snapshot.results?.sheets[0]?.sheets.map((s) => s.comment)).toEqual([
      'Jón on 0',
      'Sigga on 0',
    ]);
  });

  it('limits shared comments to one line', async () => {
    await run('host:start', {});
    await expect(score(jon, 0, 8, 'x'.repeat(81))).rejects.toThrow('VALIDATION');
    await score(jon, 0, 8, 'x'.repeat(80));
  });

  it('keeps notes private in rooms from before shared comments', async () => {
    t.db.update(rooms).set({ sharedComments: false }).where(eq(rooms.code, code)).run();
    await playToTheEnd();
    const host = loadHostSnapshot(t.db, room());
    expect(host.room.sharedComments).toBe(false);
    expect(JSON.stringify(host)).not.toContain(' on ');
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/rooms/${code}/results`,
      payload: { password: 'skal26' },
    });
    expect(res.body).not.toContain(' on ');
    // The taster still sees their own note.
    expect(loadTasterSnapshot(t.db, room(), jon).final?.mine[0]?.note).toBe('Jón on 0');
  });

  it('gives a taster the group ranking and only their own sheets and notes', async () => {
    await playToTheEnd();
    const mine = loadTasterSnapshot(t.db, room(), jon);
    expect(mine.final?.ranking.map((r) => [r.name, r.rank])).toEqual([
      ['A', 1],
      ['B', 2],
      ['C', 2],
    ]);
    expect(mine.final?.ranking[0]).not.toHaveProperty('criterionAverages');
    expect(mine.final?.mine.map((m) => [m.total, m.note])).toEqual([
      [8, 'Jón on 0'],
      [7, 'Jón on 1'],
      [6, 'Jón on 2'],
    ]);
    // Awards may name other tasters, but carry none of their numbers.
    const { awards, ...rest } = mine.final!;
    expect(awards.length).toBeGreaterThan(0);
    expect(awards.every((a) => a.value === null && a.detail === null)).toBe(true);
    expect(JSON.stringify({ ...mine, final: rest })).not.toContain('Sigga');
  });

  it('has no results before the tasting finishes', async () => {
    await run('host:start', {});
    expect(loadHostSnapshot(t.db, room()).results).toBeNull();
    expect(loadTasterSnapshot(t.db, room(), jon).final).toBeNull();
  });
});

describe('POST /api/rooms/:code/results', () => {
  const post = (body?: object, headers: Record<string, string> = {}) =>
    t.app.inject({
      method: 'POST',
      url: `/api/rooms/${code}/results`,
      headers,
      ...(body && { payload: body }),
    });

  it('needs the password or a token of this room', async () => {
    await playToTheEnd();
    expect((await post({ password: 'nope' })).json()).toMatchObject({
      error: { code: 'BAD_PASSWORD' },
    });
    expect((await post()).statusCode).toBe(400);

    for (const res of [
      await post({ password: 'skal26' }),
      await post(undefined, { authorization: `Bearer ${hostToken}` }),
      await post(undefined, { authorization: `Bearer ${jonToken}` }),
    ]) {
      expect(res.statusCode).toBe(200);
      const results = resultsSnapshotSchema.parse(res.json());
      expect(results.results.ranking.map((r) => r.name)).toEqual(['A', 'B', 'C']);
      expect(results.participants.map((p) => p.displayName)).toEqual(['Jón', 'Sigga']);
      expect(res.body).not.toMatch(/argon2|skal26/);
      expect(results.results.sheets[0]?.sheets[0]?.comment).toBe('Jón on 0');
    }
  });

  it('is only available once the tasting has finished', async () => {
    const res = await post({ password: 'skal26' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'INVALID_STATE' } });
  });

  it('rate-limits wrong passwords', async () => {
    await playToTheEnd();
    for (let i = 0; i < 10; i++) await post({ password: 'nope' });
    expect((await post({ password: 'skal26' })).statusCode).toBe(429);
  });
});
