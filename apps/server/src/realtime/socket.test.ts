import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HostSnapshot, TasterSnapshot } from '@beer/shared';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import {
  client,
  connectError,
  createRoom,
  isHost,
  joinAs,
  listen,
  type TestClient,
} from '../test/sockets.ts';

let t: TestApp;
let url: string;
let code: string;
let hostToken: string;
const clients: TestClient[] = [];

function open(tokens: { host?: string; participant?: string }) {
  const c = client(url, { code, tokens });
  clients.push(c);
  return c;
}

beforeEach(async () => {
  t = await createTestApp();
  url = await listen(t);
  ({ code, hostToken } = await createRoom(t));
});
afterEach(async () => {
  clients.splice(0).forEach((c) => c.close());
  await t.close();
});

const onlineNames = (s: HostSnapshot) =>
  s.participants.filter((p) => p.online).map((p) => p.displayName);

describe('handshake', () => {
  it('rejects unknown rooms and missing or wrong tokens', async () => {
    expect(await connectError(url, { code: 'ZZZZZZ', tokens: { host: hostToken } })).toBe(
      'ROOM_NOT_FOUND',
    );
    expect(await connectError(url, { code, tokens: {} })).toBe('UNAUTHORIZED');
    expect(await connectError(url, { code, tokens: { host: 'nope', participant: 'nope' } })).toBe(
      'UNAUTHORIZED',
    );
    expect(await connectError(url, { nonsense: true })).toBe('ROOM_NOT_FOUND');
  });

  it('sends each role its snapshot on connect', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const host = open({ host: hostToken });
    expect((await host.next<HostSnapshot>()).role).toBe('host');

    const taster = open({ participant: jon.participantToken });
    const mine = await taster.next<TasterSnapshot>();
    expect(mine).toMatchObject({ role: 'taster', me: { displayName: 'Jón', removed: false } });
  });

  it('gives a device holding both tokens one snapshot per role', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const both = open({ host: hostToken, participant: jon.participantToken });
    await both.next((s) => s.role === 'taster');
    expect(both.snapshots.map((s) => s.role).sort()).toContain('host');
  });
});

describe('live lobby', () => {
  it('shows tasters joining and coming online or going offline', async () => {
    const host = open({ host: hostToken });
    await host.next();

    const joined = host.next<HostSnapshot>((s) => isHost(s) && s.participants.length === 1);
    const jon = await joinAs(t, code, 'Jón');
    expect((await joined).participants[0]).toMatchObject({ displayName: 'Jón', online: false });

    const online = host.next<HostSnapshot>((s) => isHost(s) && onlineNames(s).length === 1);
    const taster = open({ participant: jon.participantToken });
    expect(onlineNames(await online)).toEqual(['Jón']);

    const offline = host.next<HostSnapshot>((s) => isHost(s) && onlineNames(s).length === 0);
    taster.close();
    expect(onlineNames(await offline)).toEqual([]);
  });

  it('counts a taster with two tabs as online until both close', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const host = open({ host: hostToken });
    await host.next();
    const tab1 = open({ participant: jon.participantToken });
    await tab1.next();
    const tab2 = open({ participant: jon.participantToken });
    await tab2.next();

    tab1.close();
    const offline = host.next<HostSnapshot>((s) => isHost(s) && onlineNames(s).length === 0);
    // Nothing yet: tab 2 is still open.
    await expect(
      Promise.race([offline, new Promise((r) => setTimeout(() => r('still online'), 200))]),
    ).resolves.toBe('still online');
    tab2.close();
    expect(onlineNames(await offline)).toEqual([]);
  });
});

describe('commands', () => {
  it('lets the host remove a taster, who is told so', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const host = open({ host: hostToken });
    await host.next();
    const taster = open({ participant: jon.participantToken });
    await taster.next();

    const removedSnapshot = taster.next<TasterSnapshot>((s) => s.role === 'taster' && s.me.removed);
    expect(
      await host.command('host:removeParticipant', { participantId: jon.participantId }),
    ).toEqual({
      ok: true,
    });
    expect((await removedSnapshot).me.removed).toBe(true);
    expect(host.snapshots.at(-1)).toMatchObject({ participants: [{ removed: true }] });

    // Retrying is harmless.
    expect(
      await host.command('host:removeParticipant', { participantId: jon.participantId }),
    ).toEqual({
      ok: true,
    });
  });

  it('rejects host commands from tasters, bad payloads and unknown ids', async () => {
    const jon = await joinAs(t, code, 'Jón');
    const taster = open({ participant: jon.participantToken });
    await taster.next();
    expect(
      await taster.command('host:removeParticipant', { participantId: jon.participantId }),
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });

    const host = open({ host: hostToken });
    await host.next();
    expect(await host.command('host:removeParticipant', {})).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });
    expect(await host.command('host:removeParticipant', { participantId: 'nobody' })).toMatchObject(
      {
        ok: false,
        error: { code: 'UNKNOWN_PARTICIPANT' },
      },
    );
    expect(await host.command('host:revokeRemote', { remoteId: 'unknown' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  });
});
