import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { getRoomPassword, setCredential } from '../../lib/storage.ts';
import { beer, hostSnapshot, room } from '../../test/fixtures.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
  setCredential('K7QF2M', 'host', 'tok');
});

const snapshot = hostSnapshot({
  beers: [beer({ source: 'VINBUDIN', externalId: '28304', imageUrl: 'https://example.com/l.jpg' })],
});

describe('edit setup', () => {
  it('prefills the wizard and saves without changing the password', async () => {
    const { calls } = mockApi({
      'GET /rooms/K7QF2M/snapshot': { status: 200, body: snapshot },
      'PATCH /rooms/K7QF2M': { status: 200, body: snapshot },
    });
    const { router } = renderRoute('/room/K7QF2M/edit');

    const name = await screen.findByLabelText('Name of the tasting');
    expect(name).toHaveValue('Jólabjórsmökkun 2026');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    await userEvent.clear(name);
    await userEvent.type(name, 'Renamed');
    for (const step of ['Beers', 'Scoring', 'Order', 'Save changes']) {
      await userEvent.click(screen.getByRole('button', { name: step }));
    }

    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/host'));
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.headers.authorization).toBe('Bearer tok');
    expect(patch?.body).not.toHaveProperty('password');
    expect(patch?.body).toMatchObject({
      name: 'Renamed',
      orderMode: 'MANUAL',
      // Catalog details survive the round trip.
      beers: [
        {
          name: 'Lava',
          source: 'VINBUDIN',
          externalId: '28304',
          imageUrl: 'https://example.com/l.jpg',
          abv: 9.4,
        },
      ],
      criteria: [
        { name: 'Útlit', weight: 10 },
        { name: 'Ilmur', weight: 25 },
        { name: 'Bragð', weight: 40 },
        { name: 'Munnfylli', weight: 10 },
        { name: 'Heildarmat', weight: 15 },
      ],
    });
  });

  it('sends and remembers a new password', async () => {
    const { calls } = mockApi({
      'GET /rooms/K7QF2M/snapshot': { status: 200, body: snapshot },
      'PATCH /rooms/K7QF2M': { status: 200, body: snapshot },
    });
    renderRoute('/room/K7QF2M/edit');
    await userEvent.type(await screen.findByLabelText('New password'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Beers' }));
    expect(screen.getByText('The password must be at least 4 characters.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('New password'), 'd');
    for (const step of ['Beers', 'Scoring', 'Order', 'Save changes']) {
      await userEvent.click(screen.getByRole('button', { name: step }));
    }
    await waitFor(() => expect(getRoomPassword('K7QF2M')).toBe('abcd'));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ password: 'abcd' });
  });

  it('is locked once the tasting has started', async () => {
    mockApi({
      'GET /rooms/K7QF2M/snapshot': {
        status: 200,
        body: hostSnapshot({ room: room({ status: 'IN_PROGRESS' }) }),
      },
    });
    renderRoute('/room/K7QF2M/edit');
    expect(await screen.findByText(/setup can no longer be changed/)).toBeInTheDocument();
  });
});
