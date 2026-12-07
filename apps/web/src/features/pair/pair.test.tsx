import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, listMyTastings, setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import {
  hostRoundOpen,
  hostSnapshot,
  room,
  tasterRoundOpen,
  tasterSnapshot,
} from '../../test/fixtures.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
});

const paired = { roomCode: 'K7QF2M', room: { name: 'Jólabjór', status: 'IN_PROGRESS' } };

describe('pair page', () => {
  it('pairs a remote-only phone and opens the remote', async () => {
    const { calls } = mockApi({
      'POST /pair': { status: 201, body: { kind: 'HOST_REMOTE', remoteToken: 'rtok', ...paired } },
    });
    const { router } = renderRoute('/pair#c=abc');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/remote'));
    expect(calls.map((c) => c.body)).toEqual([{ code: 'abc' }]);
    expect(getCredentials('K7QF2M')).toEqual({ remote: 'rtok' });
    expect(listMyTastings()).toMatchObject([{ code: 'K7QF2M', roles: ['remote'] }]);
  });

  it("puts the controls on the host's own tasting phone", async () => {
    setCredential('K7QF2M', 'participant', 'ptok');
    mockApi({
      'POST /pair': { status: 201, body: { kind: 'HOST_REMOTE', remoteToken: 'rtok', ...paired } },
    });
    const { router } = renderRoute('/pair#c=abc');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/taste'));
    expect(getCredentials('K7QF2M')).toEqual({ participant: 'ptok', remote: 'rtok' });
  });

  it('takes over a taster on re-link', async () => {
    setCredential('K7QF2M', 'participant', 'someone-else');
    mockApi({
      'POST /pair': {
        status: 201,
        body: { kind: 'RELINK', participantId: 'p-jon', participantToken: 'new', ...paired },
      },
    });
    const { router } = renderRoute('/pair#c=abc');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/taste'));
    expect(getCredentials('K7QF2M')).toEqual({ participant: 'new' });
  });

  it('explains expired or used codes', async () => {
    mockApi({
      'POST /pair': { status: 410, body: { error: { code: 'PAIRING_EXPIRED', message: 'x' } } },
    });
    const { router } = renderRoute('/pair#c=abc');
    expect(await screen.findByText(/expired or was already used/)).toBeInTheDocument();
    expect(router.state.location.hash).toBe('');
  });

  it('explains a link without a code', async () => {
    const { calls } = mockApi({});
    renderRoute('/pair');
    expect(screen.getByText(/missing its code/)).toBeInTheDocument();
    expect(calls).toEqual([]);
  });
});

describe('host controls on a tasting phone', () => {
  async function open() {
    setCredential('K7QF2M', 'participant', 'ptok');
    setCredential('K7QF2M', 'remote', 'rtok');
    renderRoute('/room/K7QF2M/taste');
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    return lastSocket();
  }

  it('shows the bar above the taster view and runs host commands', async () => {
    const socket = await open();
    expect(socket.options.auth).toEqual({
      code: 'K7QF2M',
      tokens: { participant: 'ptok', remote: 'rtok' },
    });
    socket.serverSnapshot(tasterSnapshot());
    socket.serverSnapshot(
      hostSnapshot({ participants: [{ ...hostRoundOpen().participants[0]! }] }),
    );
    const bar = await screen.findByRole('region', { name: 'Host' });
    expect(bar).toHaveTextContent('1 joined');
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(socket.sent).toEqual([{ name: 'host:start', payload: {} }]);
    expect(screen.getByRole('heading', { name: "You're in" })).toBeInTheDocument();
  });

  it('asks before revealing with scores missing', async () => {
    const socket = await open();
    socket.serverSnapshot(tasterRoundOpen());
    socket.serverSnapshot(hostRoundOpen());
    await userEvent.click(await screen.findByRole('button', { name: 'Reveal (1/3)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reveal without 2?' }));
    expect(socket.sent).toEqual([{ name: 'host:reveal', payload: { roundIndex: 0, force: true } }]);
  });

  it('drops the bar when the remote is revoked and reconnects as a taster', async () => {
    const socket = await open();
    socket.serverSnapshot(tasterSnapshot());
    socket.serverSnapshot(hostSnapshot());
    await screen.findByRole('region', { name: 'Host' });
    socket.fire('credentialRevoked', { kind: 'remote' });
    await waitFor(() => expect(fakeSockets).toHaveLength(2));
    expect(lastSocket().options.auth).toEqual({ code: 'K7QF2M', tokens: { participant: 'ptok' } });
    expect(screen.queryByRole('region', { name: 'Host' })).not.toBeInTheDocument();
    expect(getCredentials('K7QF2M')).toEqual({ participant: 'ptok' });
  });

  it('explains when the taster was re-linked to another device', async () => {
    const socket = await open();
    socket.serverSnapshot(tasterSnapshot({ room: room({ status: 'IN_PROGRESS' }) }));
    await screen.findByText('Sigga');
    socket.fire('credentialRevoked', { kind: 'participant' });
    expect(
      await screen.findByText('This device is no longer linked to Sigga.'),
    ).toBeInTheDocument();
    expect(getCredentials('K7QF2M').participant).toBeUndefined();
  });
});

describe('remote page', () => {
  it('shows the current beer and the host controls', async () => {
    setCredential('K7QF2M', 'remote', 'rtok');
    renderRoute('/room/K7QF2M/remote');
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    lastSocket().serverSnapshot(hostRoundOpen({ allSubmitted: true }));
    expect(await screen.findByRole('heading', { name: 'Lava' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(lastSocket().sent).toEqual([
      { name: 'host:reveal', payload: { roundIndex: 0, force: false } },
    ]);
  });

  it('says when the device is not a remote', async () => {
    renderRoute('/room/K7QF2M/remote');
    expect(await screen.findByText(/not paired as a remote/)).toBeInTheDocument();
  });
});
