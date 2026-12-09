import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CreateRoomInput, HostSnapshot, TasterSnapshot } from '@beer/shared';
import { beers, rooms } from '../db/schema.ts';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { client, createRoom, joinAs, listen, type TestClient } from '../test/sockets.ts';

const input: CreateRoomInput = {
  name: 'Smökkun',
  password: 'skal26',
  orderMode: 'MANUAL',
  theme: 'STANDARD',
  criteria: [
    { name: 'Bragð', weight: 60 },
    { name: 'Ilmur', weight: 40 },
  ],
  beers: ['Lava', 'Úlfur IPA', 'Einstök White Ale'].map((name) => ({
    source: 'MANUAL' as const,
    externalId: null,
    name,
    brewery: null,
    style: null,
    abv: null,
    volumeMl: null,
    country: null,
    ibu: null,
    description: null,
    imageUrl: null,
  })),
};

let t: TestApp;
let url: string;
let code: string;
let host: TestClient;
const clients: TestClient[] = [];

type Taster = { id: string; c: TestClient };

async function taster(name: string): Promise<Taster> {
  const joined = await joinAs(t, code, name);
  const c = client(url, { code, tokens: { participant: joined.participantToken } });
  clients.push(c);
  await c.next();
  await settle();
  return { id: joined.participantId, c };
}

const latestHost = () => host.snapshots.filter((s) => s.role === 'host').at(-1) as HostSnapshot;
const latest = (x: Taster) => x.c.snapshots.at(-1) as TasterSnapshot;
/**
 * Every change broadcasts to every connected client, so after an action we
 * let all in-flight snapshots land before reading the latest ones.
 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

beforeEach(async () => {
  t = await createTestApp();
  url = await listen(t);
  const created = await createRoom(t, input);
  code = created.code;
  host = client(url, { code, tokens: { host: created.hostToken } });
  clients.push(host);
  await host.next();
});
afterEach(async () => {
  clients.splice(0).forEach((c) => c.close());
  await t.close();
});

function criterionIds() {
  const s = latestHost();
  return { taste: s.criteria[0]!.id, aroma: s.criteria[1]!.id };
}

async function submit(x: Taster, roundIndex: number, taste: number, aroma: number, note?: string) {
  const { taste: tid, aroma: aid } = criterionIds();
  const ack = await x.c.command('taster:submitSheet', {
    roundIndex,
    scores: { [tid]: taste, [aid]: aroma },
    ...(note !== undefined && { note }),
  });
  await settle();
  return ack;
}

async function hostCommand(name: string, payload: object) {
  const ack = await host.command(name, payload);
  await settle();
  return ack;
}

describe('tasting loop', () => {
  it('needs at least one taster to start', async () => {
    expect(await host.command('host:start', {})).toMatchObject({
      ok: false,
      error: { code: 'NO_PARTICIPANTS' },
    });
  });

  it('runs rounds with private sheets, reveal, reopen and next beer', async () => {
    const jon = await taster('Jón');
    const sigga = await taster('Sigga');

    // Start: round 0 opens with the first beer; tasters only see that beer.
    expect(await hostCommand('host:start', {})).toEqual({ ok: true });
    const started = latestHost();
    expect(started.room.status).toBe('IN_PROGRESS');
    expect(started.tasting).toMatchObject({
      round: { index: 0, status: 'OPEN', submittedBy: [], result: null },
      progress: { position: 1, total: 3 },
      remainingCount: 2,
    });
    expect(started.tasting?.nextUpBeerId).toBe(started.beers[1]!.id);
    expect(latest(jon).round).toMatchObject({ index: 0, status: 'OPEN', beer: { name: 'Lava' } });
    expect(JSON.stringify(latest(jon))).not.toMatch(/Úlfur|Einstök/);
    const dbRoom = t.db.select().from(rooms).where(eq(rooms.code, code)).get()!;
    expect(dbRoom.startedAt).not.toBeNull();
    expect(dbRoom.lastActivityAt).toBe(dbRoom.startedAt);
    expect(
      t.db
        .select()
        .from(beers)
        .where(eq(beers.roomId, dbRoom.id))
        .all()
        .map((b) => b.tastingPosition),
    ).toEqual([0, 1, 2]);

    // Incomplete sheets are rejected.
    expect(
      await jon.c.command('taster:submitSheet', {
        roundIndex: 0,
        scores: { [criterionIds().taste]: 8 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });

    // Jón submits: the host sees that he did, but no values; Sigga sees nothing of his.
    expect(await submit(jon, 0, 8, 7, 'Grapefruit')).toEqual({ ok: true });
    expect(latestHost().tasting?.round).toMatchObject({ submittedBy: [jon.id], result: null });
    expect(latest(jon).round?.mySheet).toMatchObject({ note: 'Grapefruit', total: 7.6 });
    expect(latest(sigga).round?.mySheet).toBeNull();
    expect(JSON.stringify(latest(sigga))).not.toContain('Grapefruit');
    expect(JSON.stringify(latestHost())).not.toContain('Grapefruit');

    // Reveal waits for everyone unless forced.
    expect(await host.command('host:reveal', { roundIndex: 0, force: false })).toMatchObject({
      ok: false,
      error: { code: 'NOT_ALL_SUBMITTED' },
    });
    await submit(sigga, 0, 6, 9, 'Too bitter');
    expect(latestHost().tasting?.allSubmitted).toBe(true);
    expect(await hostCommand('host:reveal', { roundIndex: 0, force: false })).toEqual({
      ok: true,
    });

    // Host: every sheet with its shared comment. Taster: own sheet + group aggregates only.
    const revealed = latestHost().tasting!.round!;
    expect(revealed.status).toBe('REVEALED');
    expect(revealed.result?.score).toBeCloseTo((7.6 + 7.2) / 2, 10);
    expect(revealed.result?.sheets.map((s) => [s.participantId, s.total])).toEqual([
      [jon.id, 7.6],
      [sigga.id, expect.closeTo(7.2, 10)],
    ]);
    expect(revealed.result?.sheets.map((s) => s.comment)).toEqual([
      expect.stringContaining('Grapefruit'),
      'Too bitter',
    ]);
    const jonView = latest(jon).round!;
    expect(jonView.result).toEqual({
      score: expect.closeTo(7.4, 10),
      criterionAverages: { [criterionIds().taste]: 7, [criterionIds().aroma]: 8 },
      sheetCount: 2,
    });
    expect(jonView.result).not.toHaveProperty('sheets');
    expect(JSON.stringify(latest(jon))).not.toContain('Too bitter');
    expect(JSON.stringify(latest(jon))).not.toContain(sigga.id);

    // Submitting after the reveal is refused; reopening allows a fix.
    expect(
      await jon.c.command('taster:submitSheet', {
        roundIndex: 0,
        scores: { [criterionIds().taste]: 1, [criterionIds().aroma]: 1 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'ROUND_NOT_OPEN' } });
    await hostCommand('host:reopen', { roundIndex: 0 });
    expect(latest(jon).round).toMatchObject({ status: 'OPEN', reopened: true });
    expect(latestHost().tasting?.round?.submittedBy).toHaveLength(2);
    await submit(jon, 0, 10, 10);
    await hostCommand('host:reveal', { roundIndex: 0, force: false });
    expect(latestHost().tasting?.round?.result?.score).toBeCloseTo((10 + 7.2) / 2, 10);
    expect(latestHost().tasting?.round?.reopened).toBe(false);

    // Next beer; a stale retry doesn't skip ahead.
    await hostCommand('host:nextBeer', { roundIndex: 0 });
    expect(latestHost().tasting).toMatchObject({
      round: { index: 1, status: 'OPEN' },
      progress: { position: 2, total: 3 },
    });
    expect(latest(sigga).round?.beer.name).toBe('Úlfur IPA');
    expect(await host.command('host:nextBeer', { roundIndex: 0 })).toMatchObject({
      ok: false,
      error: { code: 'ROUND_MISMATCH' },
    });
  });

  it('lets the host force a reveal and late joiners score the current beer', async () => {
    const jon = await taster('Jón');
    await taster('Ari');
    await hostCommand('host:start', {});
    await submit(jon, 0, 8, 8);

    const late = await taster('Helga');
    expect(latest(late).round?.beer.name).toBe('Lava');
    await submit(late, 0, 6, 6);

    expect(await hostCommand('host:reveal', { roundIndex: 0, force: true })).toEqual({
      ok: true,
    });
    expect(latestHost().tasting?.round?.result?.sheetCount).toBe(2);
  });

  it('runs to the end and reveals the final results', async () => {
    const jon = await taster('Jón');
    await hostCommand('host:start', {});
    for (let round = 0; round < 3; round++) {
      await submit(jon, round, 7, 7);
      await hostCommand('host:reveal', { roundIndex: round, force: false });
      if (round < 2) await hostCommand('host:nextBeer', { roundIndex: round });
    }
    expect(latestHost().tasting?.canRevealFinal).toBe(true);
    expect(await hostCommand('host:revealFinal', {})).toEqual({ ok: true });
    expect(latestHost().room.status).toBe('FINISHED');
  });

  it('blocks removed tasters from scoring', async () => {
    const jon = await taster('Jón');
    await taster('Ari');
    await hostCommand('host:start', {});
    await hostCommand('host:removeParticipant', { participantId: jon.id });
    expect(
      await jon.c.command('taster:submitSheet', {
        roundIndex: 0,
        scores: { [criterionIds().taste]: 5, [criterionIds().aroma]: 5 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'PARTICIPANT_REMOVED' } });
  });
});
