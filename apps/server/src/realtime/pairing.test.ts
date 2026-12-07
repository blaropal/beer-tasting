import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  hostSnapshotSchema,
  pairingCodeResultSchema,
  pairResponseSchema,
  type HostSnapshot,
  type TasterSnapshot,
} from '@beer/shared';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import {
  client,
  connectError,
  createRoom,
  joinAs,
  listen,
  type TestClient,
} from '../test/sockets.ts';

let t: TestApp;
let url: string;
let code: string;
let hostToken: string;
let now: number;
let host: TestClient;
const clients: TestClient[] = [];

function open(tokens: { host?: string; remote?: string; participant?: string }) {
  const c = client(url, { code, tokens });
  clients.push(c);
  return c;
}

const settle = () => new Promise((r) => setTimeout(r, 60));
const latestHost = (c: TestClient) =>
  c.snapshots.filter((s) => s.role === 'host').at(-1) as HostSnapshot;

async function pairingCode(payload: object) {
  const ack = await host.command('host:createPairingCode', payload);
  if (!ack.ok) throw new Error(JSON.stringify(ack));
  return pairingCodeResultSchema.parse(ack.data);
}

const pair = (pairing: string, userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)') =>
  t.app.inject({
    method: 'POST',
    url: '/api/pair',
    payload: { code: pairing },
    headers: { 'user-agent': userAgent },
  });

function revoked(c: TestClient) {
  return new Promise<{ kind: string; disconnected: boolean }>((resolve) => {
    let kind = '';
    c.socket.on('credentialRevoked', (p: { kind: string }) => (kind = p.kind));
    c.socket.on('disconnect', () => resolve({ kind, disconnected: true }));
  });
}

beforeEach(async () => {
  now = 1_800_000_000_000;
  t = await createTestApp({}, { now: () => now });
  url = await listen(t);
  ({ code, hostToken } = await createRoom(t));
  host = open({ host: hostToken });
  await host.next();
});
afterEach(async () => {
  clients.splice(0).forEach((c) => c.close());
  await t.close();
});

describe('host remote', () => {
  it('pairs once with a 2-minute code and gets host control', async () => {
    const { code: pairing, expiresAt } = await pairingCode({ purpose: 'HOST_REMOTE' });
    expect(new Date(expiresAt).getTime()).toBe(now + 120_000);

    const res = await pair(pairing);
    expect(res.statusCode).toBe(201);
    const paired = pairResponseSchema.parse(res.json());
    if (paired.kind !== 'HOST_REMOTE') throw new Error('wrong kind');
    expect(paired).toMatchObject({ roomCode: code, room: { status: 'LOBBY' } });

    // Single use.
    const again = await pair(pairing);
    expect(again.statusCode).toBe(410);
    expect(again.json()).toMatchObject({ error: { code: 'PAIRING_EXPIRED' } });

    // The remote gets the host snapshot and can run host commands.
    await joinAs(t, code, 'Jón');
    const remote = open({ remote: paired.remoteToken });
    expect((await remote.next()).role).toBe('host');
    await settle();
    expect(latestHost(host).remotes).toEqual([
      expect.objectContaining({ label: 'iPhone', online: true }),
    ]);
    expect(await remote.command('host:start', {})).toEqual({ ok: true });

    // It also works for REST host endpoints.
    const snap = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${code}/snapshot`,
      headers: { authorization: `Bearer ${paired.remoteToken}` },
    });
    expect(hostSnapshotSchema.parse(snap.json()).room.status).toBe('IN_PROGRESS');
  });

  it('rejects expired codes', async () => {
    const { code: pairing } = await pairingCode({ purpose: 'HOST_REMOTE' });
    now += 120_001;
    expect((await pair(pairing)).statusCode).toBe(410);
  });

  it('can be revoked, which disconnects it for good', async () => {
    const paired = pairResponseSchema.parse(
      (await pair((await pairingCode({ purpose: 'HOST_REMOTE' })).code)).json(),
    );
    if (paired.kind !== 'HOST_REMOTE') throw new Error('wrong kind');
    const remote = open({ remote: paired.remoteToken });
    await remote.next();
    await settle();
    const remoteId = latestHost(host).remotes[0]!.id;

    const gone = revoked(remote);
    expect(await host.command('host:revokeRemote', { remoteId })).toEqual({ ok: true });
    expect(await gone).toEqual({ kind: 'remote', disconnected: true });
    await settle();
    expect(latestHost(host).remotes).toEqual([]);
    expect(await connectError(url, { code, tokens: { remote: paired.remoteToken } })).toBe(
      'UNAUTHORIZED',
    );
  });

  it('is only available to the host', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const taster = open({ participant: jon.participantToken });
    await taster.next();
    expect(
      await taster.command('host:createPairingCode', { purpose: 'HOST_REMOTE' }),
    ).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('rate-limits wrong codes', async () => {
    for (let i = 0; i < 10; i++) await pair('nonsense');
    expect((await pair('nonsense')).statusCode).toBe(429);
  });
});

describe('re-link', () => {
  it('moves a taster with their scores to a new device and cuts off the old one', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const oldPhone = open({ participant: jon.participantToken });
    await oldPhone.next();
    await host.command('host:start', {});
    await settle();
    const [taste, aroma, ...rest] = latestHost(host).criteria.map((c) => c.id);
    const scores = Object.fromEntries([taste, aroma, ...rest].map((id) => [id, 7]));
    expect(await oldPhone.command('taster:submitSheet', { roundIndex: 0, scores })).toEqual({
      ok: true,
    });

    const { code: pairing } = await pairingCode({
      purpose: 'RELINK',
      participantId: jon.participantId,
    });
    const gone = revoked(oldPhone);
    const res = pairResponseSchema.parse((await pair(pairing)).json());
    if (res.kind !== 'RELINK') throw new Error('wrong kind');
    expect(res.participantId).toBe(jon.participantId);
    expect(await gone).toEqual({ kind: 'participant', disconnected: true });

    expect(await connectError(url, { code, tokens: { participant: jon.participantToken } })).toBe(
      'UNAUTHORIZED',
    );
    const newPhone = open({ participant: res.participantToken });
    const snapshot = await newPhone.next<TasterSnapshot>();
    expect(snapshot.me.displayName).toBe('Jón');
    expect(snapshot.round?.mySheet?.total).toBe(7);
  });

  it('cannot target removed or unknown tasters', async () => {
    const jon = await joinAs(t, code, 'Jón');
    await host.command('host:removeParticipant', { participantId: jon.participantId });
    expect(
      await host.command('host:createPairingCode', {
        purpose: 'RELINK',
        participantId: jon.participantId,
      }),
    ).toMatchObject({ ok: false, error: { code: 'PARTICIPANT_REMOVED' } });
    expect(
      await host.command('host:createPairingCode', { purpose: 'RELINK', participantId: 'nobody' }),
    ).toMatchObject({ ok: false, error: { code: 'UNKNOWN_PARTICIPANT' } });
  });
});
