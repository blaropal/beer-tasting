import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, listMyTastings, setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import { tasterSnapshot } from '../../test/fixtures.ts';
import { renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
});

async function open() {
  setCredential('K7QF2M', 'participant', 'ptok');
  const view = renderRoute('/room/K7QF2M/taste');
  await waitFor(() => expect(fakeSockets.length).toBe(1));
  return view;
}

describe('taster page', () => {
  it('sends people without a token to the join page', async () => {
    const { router } = renderRoute('/room/K7QF2M/taste');
    await waitFor(() => expect(router.state.location.pathname).toBe('/join/K7QF2M'));
  });

  it('shows the waiting screen with the criteria in the lobby', async () => {
    await open();
    lastSocket().serverSnapshot(tasterSnapshot());
    expect(await screen.findByRole('heading', { name: "You're in" })).toBeInTheDocument();
    expect(screen.getByText('Sigga')).toBeInTheDocument();
    expect(screen.getByText('Bragð')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(listMyTastings()).toMatchObject([{ code: 'K7QF2M', roles: ['taster'] }]);
  });

  it('tells a removed taster', async () => {
    await open();
    lastSocket().serverSnapshot(
      tasterSnapshot({ me: { id: 'p-sigga', displayName: 'Sigga', removed: true } }),
    );
    expect(await screen.findByText('The host removed you from this tasting.')).toBeInTheDocument();
  });

  it('drops a rejected token and offers to join again', async () => {
    await open();
    lastSocket().serverReject('UNAUTHORIZED');
    expect(
      await screen.findByText('This device is no longer part of the tasting.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Join again/ })).toHaveAttribute(
      'href',
      '/join/K7QF2M',
    );
    expect(getCredentials('K7QF2M')).toEqual({});
  });
});
