import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, getRoomPassword, setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import { hostSnapshot, participant } from '../../test/fixtures.ts';
import { renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
});

async function openDashboard(path = '/room/K7QF2M/host') {
  const view = renderRoute(path);
  await waitFor(() => expect(fakeSockets.length).toBeGreaterThan(0));
  return view;
}

describe('host dashboard', () => {
  it('takes credentials from a host link and connects with them', async () => {
    const { router } = await openDashboard('/room/k7qf2m/host#t=tok&p=skal26');
    expect(lastSocket().options.auth).toEqual({ code: 'K7QF2M', tokens: { host: 'tok' } });
    expect(getCredentials('K7QF2M')).toEqual({ host: 'tok' });
    expect(getRoomPassword('K7QF2M')).toBe('skal26');
    expect(router.state.location.hash).toBe('');

    lastSocket().serverSnapshot(hostSnapshot());
    expect(await screen.findByText('K7QF2M')).toBeInTheDocument();
    expect(screen.getByText('2 beers, fixed order, 5 criteria')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'QR code linking to the join page' }),
    ).toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/join/K7QF2M`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit setup' })).toHaveAttribute(
      'href',
      '/room/K7QF2M/edit',
    );

    expect(screen.queryByText('skal26')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'show' }));
    expect(screen.getByText('skal26')).toBeInTheDocument();
  });

  it('dresses the room for Christmas when the host chose the theme', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    const { unmount } = await openDashboard();
    const snapshot = hostSnapshot();
    lastSocket().serverSnapshot({ ...snapshot, room: { ...snapshot.room, theme: 'CHRISTMAS' } });
    expect(
      await screen.findByText('2 beers, fixed order, 5 criteria, Christmas theme'),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('christmas');
    expect(document.querySelector('.snowfall')).not.toBeNull();
    unmount();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('lists active tasters live, marking who is offline', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    await openDashboard();
    lastSocket().serverSnapshot(hostSnapshot());
    expect(await screen.findByText('Tasters appear here as they join.')).toBeInTheDocument();

    lastSocket().serverSnapshot(
      hostSnapshot({
        participants: [
          participant(),
          participant({ id: 'p-vedis', displayName: 'Védís', online: false }),
          participant({ id: 'p-gone', displayName: 'Gone', removed: true }),
        ],
      }),
    );
    const list = screen.getAllByRole('list').at(0)!;
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Jón'),
      expect.stringMatching(/Védís.*offline/),
    ]);
    expect(screen.getByText('2 joined')).toBeInTheDocument();
    expect(screen.queryByText('Gone')).not.toBeInTheDocument();
  });

  it('removes a taster after confirmation', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    await openDashboard();
    lastSocket().serverSnapshot(hostSnapshot({ participants: [participant()] }));

    await userEvent.click(await screen.findByRole('button', { name: 'Remove Jón' }));
    expect(screen.getByText('Remove Jón?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(lastSocket().sent).toEqual([
      { name: 'host:removeParticipant', payload: { participantId: 'p-jon' } },
    ]);
  });

  it('copies a host link containing the token and password', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await openDashboard('/room/K7QF2M/host#t=tok&p=skal26');
    lastSocket().serverSnapshot(hostSnapshot());

    await userEvent.click(await screen.findByRole('button', { name: 'Copy host link' }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/room/K7QF2M/host#t=tok&p=skal26`,
    );
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows when the connection drops', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    await openDashboard();
    lastSocket().serverSnapshot(hostSnapshot());
    await screen.findByText('K7QF2M');
    lastSocket().serverDisconnect();
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting…');
  });

  it('explains when this device has no host access', async () => {
    renderRoute('/room/K7QF2M/host');
    expect(await screen.findByText(/does not have host access/)).toBeInTheDocument();
    expect(fakeSockets).toEqual([]);
  });

  it('treats a rejected token as no access', async () => {
    setCredential('K7QF2M', 'host', 'stale');
    await openDashboard();
    lastSocket().serverReject('UNAUTHORIZED');
    expect(await screen.findByText(/does not have host access/)).toBeInTheDocument();
  });

  it('says when the password was set on another device', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    await openDashboard();
    lastSocket().serverSnapshot(hostSnapshot());
    expect(await screen.findByText(/only visible on the device that created/)).toBeInTheDocument();
  });
});
