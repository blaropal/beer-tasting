import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import {
  getCredentials,
  getRoomPassword,
  listMyTastings,
  rememberTasting,
  setCredential,
  setRoomPassword,
} from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import { hostSnapshot, tasterSnapshot } from '../../test/fixtures.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
});

function remember(code: string, name: string, role: 'host' | 'taster', token: string) {
  rememberTasting({ code, name, status: 'IN_PROGRESS', role });
  setCredential(code, role === 'host' ? 'host' : 'participant', token);
}

describe('My tastings', () => {
  it('refreshes statuses and drops rooms that are gone', async () => {
    remember('AAAAAA', 'Still going', 'taster', 'tok-a');
    remember('BBBBBB', 'Cleaned up', 'host', 'tok-b');
    const { calls } = mockApi({
      'POST /rooms/status': {
        status: 200,
        body: {
          rooms: [
            { code: 'AAAAAA', status: 'FINISHED' },
            { code: 'BBBBBB', status: 'GONE' },
          ],
        },
      },
    });
    renderRoute('/');
    await waitFor(() => expect(screen.queryByText('Cleaned up')).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: /Still going/ })).toHaveTextContent('finished');
    expect(calls[0]!.body).toEqual({
      rooms: [
        { code: 'BBBBBB', token: 'tok-b' },
        { code: 'AAAAAA', token: 'tok-a' },
      ],
    });
    expect(getCredentials('BBBBBB')).toEqual({});
  });

  it('removes a tasting from this device only', async () => {
    remember('AAAAAA', 'Old tasting', 'taster', 'tok-a');
    const { calls } = mockApi({
      'POST /rooms/status': {
        status: 200,
        body: { rooms: [{ code: 'AAAAAA', status: 'IN_PROGRESS' }] },
      },
    });
    renderRoute('/');
    await userEvent.click(screen.getByRole('button', { name: 'Options for Old tasting' }));
    // A taster can't cancel the tasting, only forget it.
    expect(screen.queryByRole('button', { name: 'Cancel tasting' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove from list' }));
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));

    expect(screen.queryByText('Old tasting')).not.toBeInTheDocument();
    expect(listMyTastings()).toEqual([]);
    expect(getCredentials('AAAAAA')).toEqual({});
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
  });

  it('lets the host cancel an unfinished tasting after confirming', async () => {
    remember('AAAAAA', 'Abandoned', 'host', 'host-tok');
    setRoomPassword('AAAAAA', 'skal26');
    const { calls } = mockApi({
      'POST /rooms/status': {
        status: 200,
        body: { rooms: [{ code: 'AAAAAA', status: 'IN_PROGRESS' }] },
      },
      'DELETE /rooms/AAAAAA': { status: 204 },
    });
    renderRoute('/');
    await userEvent.click(screen.getByRole('button', { name: 'Options for Abandoned' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel tasting' }));
    const group = screen.getByRole('group', { name: 'Cancel tasting' });
    expect(group).toHaveTextContent("Cancel “Abandoned”? Everyone's scores are deleted.");
    expect(within(group).getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await userEvent.click(within(group).getByRole('button', { name: 'Yes, cancel tasting' }));

    await waitFor(() => expect(screen.queryByText('Abandoned')).not.toBeInTheDocument());
    const del = calls.find((c) => c.method === 'DELETE')!;
    expect(del.headers.authorization).toBe('Bearer host-tok');
    expect(getCredentials('AAAAAA')).toEqual({});
    expect(getRoomPassword('AAAAAA')).toBeNull();
  });
});

describe('cancelled rooms', () => {
  it('tells tasters the host cancelled, and forgets the room', async () => {
    remember('K7QF2M', 'Jól', 'taster', 'p-tok');
    renderRoute('/room/K7QF2M/taste');
    await waitFor(() => expect(fakeSockets.length).toBeGreaterThan(0));
    lastSocket().serverSnapshot(tasterSnapshot());
    lastSocket().fire('roomCancelled', {});
    expect(await screen.findByText('The host cancelled this tasting.')).toBeInTheDocument();
    expect(listMyTastings()).toEqual([]);
    expect(getCredentials('K7QF2M')).toEqual({});
  });

  it('lets the host cancel from the lobby and goes home', async () => {
    setCredential('K7QF2M', 'host', 'host-tok');
    mockApi({ 'DELETE /rooms/K7QF2M': { status: 204 } });
    const { router } = renderRoute('/room/K7QF2M/host');
    await waitFor(() => expect(fakeSockets.length).toBeGreaterThan(0));
    lastSocket().serverSnapshot(hostSnapshot());
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel tasting' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel tasting' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(getCredentials('K7QF2M')).toEqual({});
  });
});
