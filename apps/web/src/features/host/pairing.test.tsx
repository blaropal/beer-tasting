import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HostSnapshot } from '@beer/shared';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import {
  hostRoundOpen,
  hostRoundRevealed,
  hostSnapshot,
  participant,
} from '../../test/fixtures.ts';
import { renderRoute } from '../../test/render.tsx';

const future = () => new Date(Date.now() + 120_000).toISOString();

beforeEach(async () => {
  await setLocale('en');
});

/** The remote option sits behind the header's ☰ menu. */
async function openRemoteOption() {
  await userEvent.click(await screen.findByRole('button', { name: 'Menu' }));
  await userEvent.click(screen.getByRole('menuitem', { name: /Control from phone/ }));
}

async function show(
  snapshot: HostSnapshot,
  tokens: { host?: string; remote?: string } = { host: 'tok' },
) {
  if (tokens.host) setCredential('K7QF2M', 'host', tokens.host);
  if (tokens.remote) setCredential('K7QF2M', 'remote', tokens.remote);
  renderRoute('/room/K7QF2M/host');
  await waitFor(() => expect(fakeSockets).toHaveLength(1));
  const socket = lastSocket();
  socket.respond = (name) =>
    name === 'host:createPairingCode'
      ? { ok: true, data: { code: 'pair-code', expiresAt: future() } }
      : { ok: true };
  socket.serverSnapshot(snapshot);
  return socket;
}

describe('pairing a host remote', () => {
  it('keeps the option in a small menu that closes with Escape', async () => {
    await show(hostSnapshot());
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    const menu = await screen.findByRole('button', { name: 'Menu' });
    await userEvent.click(menu);
    expect(screen.getByRole('menuitem', { name: 'Control from phone' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(menu).toHaveFocus();
  });

  it('shows a single-use QR on request and closes once a remote pairs', async () => {
    const socket = await show(hostSnapshot());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await openRemoteOption();
    expect(await screen.findByRole('img', { name: 'QR code for pairing' })).toBeInTheDocument();
    expect(socket.sent).toEqual([
      { name: 'host:createPairingCode', payload: { purpose: 'HOST_REMOTE' } },
    ]);

    socket.serverSnapshot(
      hostSnapshot({
        remotes: [{ id: 'r1', label: 'iPhone', createdAt: future(), online: true }],
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('lists paired remotes and revokes them', async () => {
    const socket = await show(
      hostSnapshot({
        remotes: [{ id: 'r1', label: 'iPhone', createdAt: future(), online: false }],
      }),
    );
    await openRemoteOption();
    expect(screen.getByText('offline')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Revoke iPhone' }));
    expect(socket.sent.at(-1)).toEqual({ name: 'host:revokeRemote', payload: { remoteId: 'r1' } });
  });

  it('offers a new code once the old one expires', async () => {
    const socket = await show(hostSnapshot());
    socket.respond = () => ({
      ok: true,
      data: { code: 'old', expiresAt: new Date(Date.now() - 1000).toISOString() },
    });
    await openRemoteOption();
    expect(await screen.findByText('Code expired')).toBeInTheDocument();
    socket.respond = () => ({ ok: true, data: { code: 'new', expiresAt: future() } });
    await userEvent.click(screen.getByRole('button', { name: 'New code' }));
    expect(await screen.findByRole('img', { name: 'QR code for pairing' })).toBeInTheDocument();
    expect(socket.sent).toHaveLength(2);
  });

  it('takes focus, closes with Escape and gives focus back', async () => {
    await show(hostSnapshot());
    await openRemoteOption();
    await screen.findByRole('dialog');
    const opener = screen.getByRole('button', { name: 'Menu' });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe('re-link', () => {
  it('creates a re-link code for a taster in the lobby', async () => {
    const socket = await show(hostSnapshot({ participants: [participant()] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Re-link Jón' }));
    expect(await screen.findByRole('heading', { name: 'Re-link Jón' })).toBeInTheDocument();
    expect(socket.sent).toEqual([
      { name: 'host:createPairingCode', payload: { purpose: 'RELINK', participantId: 'p-jon' } },
    ]);
  });

  it('is available for a taster during a round too', async () => {
    const socket = await show(hostRoundOpen());
    await userEvent.click(await screen.findByRole('button', { name: 'Manage Sigga' }));
    await userEvent.click(screen.getByRole('button', { name: 'Re-link Sigga' }));
    await screen.findByRole('dialog');
    expect(socket.sent[0]).toEqual({
      name: 'host:createPairingCode',
      payload: { purpose: 'RELINK', participantId: 'p-sigga' },
    });
  });
});

describe('lineup panel', () => {
  it('skips an upcoming beer after confirmation', async () => {
    const socket = await show(hostRoundOpen());
    await userEvent.click(await screen.findByText('Still to taste (2)'));
    await userEvent.click(screen.getByRole('button', { name: 'Skip Úlfur IPA' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, skip' }));
    expect(socket.sent).toEqual([{ name: 'host:skipUpcoming', payload: { beerId: 'b-ulfur' } }]);
  });

  it('only ends the tasting once the current beer is revealed', async () => {
    await show(hostRoundOpen());
    await userEvent.click(await screen.findByText('Still to taste (2)'));
    expect(screen.getByRole('button', { name: 'End tasting now' })).toBeDisabled();
    expect(screen.getByText('Reveal or skip the current beer first.')).toBeInTheDocument();
  });

  it('ends the tasting after confirmation', async () => {
    const socket = await show(hostRoundRevealed());
    await userEvent.click(await screen.findByText('Still to taste (2)'));
    await userEvent.click(screen.getByRole('button', { name: 'End tasting now' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, end' }));
    expect(socket.sent).toEqual([{ name: 'host:endTasting', payload: { roundIndex: 0 } }]);
  });
});

describe('dashboard opened by a remote', () => {
  it('connects with the remote token and has no host link to share', async () => {
    const socket = await show(hostSnapshot(), { remote: 'rtok' });
    expect(socket.options.auth).toEqual({ code: 'K7QF2M', tokens: { remote: 'rtok' } });
    expect(await screen.findByText('K7QF2M')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy host link' })).not.toBeInTheDocument();
  });

  it('loses access when the remote is revoked', async () => {
    const socket = await show(hostSnapshot(), { remote: 'rtok' });
    await screen.findByText('K7QF2M');
    socket.fire('credentialRevoked', { kind: 'remote' });
    expect(await screen.findByText(/does not have host access/)).toBeInTheDocument();
    expect(getCredentials('K7QF2M')).toEqual({});
  });
});
