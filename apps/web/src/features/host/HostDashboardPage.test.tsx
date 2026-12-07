import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostSnapshot } from '@beer/shared';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, getRoomPassword, setCredential } from '../../lib/storage.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';

const snapshot: HostSnapshot = {
  role: 'host',
  room: {
    code: 'K7QF2M',
    name: 'Jólabjórsmökkun 2026',
    status: 'LOBBY',
    orderMode: 'MANUAL',
    createdAt: '2026-12-07T18:00:00.000Z',
  },
  criteria: [{ id: 'c1', name: 'Bragð', weight: 100, position: 0 }],
  beers: [
    {
      id: 'b1',
      source: 'MANUAL',
      externalId: null,
      name: 'Lava',
      brewery: null,
      style: null,
      abv: null,
      volumeMl: null,
      country: null,
      ibu: null,
      description: null,
      imageUrl: null,
      configPosition: 0,
      tastingPosition: null,
      skipped: false,
    },
  ],
};

beforeEach(async () => {
  await setLocale('en');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('host dashboard', () => {
  it('takes credentials from a host link and removes them from the URL', async () => {
    const { calls } = mockApi({ 'GET /rooms/K7QF2M/snapshot': { status: 200, body: snapshot } });
    const { router } = renderRoute('/room/k7qf2m/host#t=tok&p=skal26');

    expect(await screen.findByText('K7QF2M')).toBeInTheDocument();
    expect(calls[0]?.headers.authorization).toBe('Bearer tok');
    expect(getCredentials('K7QF2M')).toEqual({ host: 'tok' });
    expect(getRoomPassword('K7QF2M')).toBe('skal26');
    expect(router.state.location.hash).toBe('');

    expect(screen.getByText('1 beer, fixed order, 1 criterion')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start tasting/ })).toBeDisabled();

    expect(screen.queryByText('skal26')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'show' }));
    expect(screen.getByText('skal26')).toBeInTheDocument();
  });

  it('copies a host link containing the token and password', async () => {
    mockApi({ 'GET /rooms/K7QF2M/snapshot': { status: 200, body: snapshot } });
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoute('/room/K7QF2M/host#t=tok&p=skal26');

    await userEvent.click(await screen.findByRole('button', { name: 'Copy host link' }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/room/K7QF2M/host#t=tok&p=skal26`,
    );
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('explains when this device has no host access', async () => {
    const { calls } = mockApi({});
    renderRoute('/room/K7QF2M/host');
    expect(await screen.findByText(/does not have host access/)).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('treats a rejected token as no access', async () => {
    setCredential('K7QF2M', 'host', 'stale');
    mockApi({
      'GET /rooms/K7QF2M/snapshot': {
        status: 401,
        body: { error: { code: 'UNAUTHORIZED', message: 'no' } },
      },
    });
    renderRoute('/room/K7QF2M/host');
    expect(await screen.findByText(/does not have host access/)).toBeInTheDocument();
  });

  it('says when the password was set on another device', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    mockApi({ 'GET /rooms/K7QF2M/snapshot': { status: 200, body: snapshot } });
    renderRoute('/room/K7QF2M/host');
    expect(await screen.findByText(/only visible on the device that created/)).toBeInTheDocument();
  });
});
