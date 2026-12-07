import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { getCredentials, listMyTastings, setCredential } from '../../lib/storage.ts';
import { fakeSockets } from '../../test/fakeSocket.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
});

const error = (status: number, code: string) => ({
  status,
  body: { error: { code, message: code } },
});

async function fill(password: string, name: string) {
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.type(screen.getByLabelText('Your name'), name);
  await userEvent.click(screen.getByRole('button', { name: 'Join' }));
}

describe('join page', () => {
  it('joins with the code from the QR link and opens the taster view', async () => {
    const { calls } = mockApi({
      'POST /rooms/K7QF2M/join': {
        status: 201,
        body: {
          participantId: 'p-sigga',
          participantToken: 'ptok',
          room: { name: 'Jólabjórsmökkun 2026', status: 'LOBBY' },
        },
      },
    });
    const { router } = renderRoute('/join/k7qf2m');
    expect(screen.getByLabelText('Room code')).toHaveValue('K7QF2M');

    await fill('skal26', '  Sigga ');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/taste'));
    expect(calls[0]?.body).toEqual({ password: 'skal26', displayName: 'Sigga' });
    expect(getCredentials('K7QF2M')).toEqual({ participant: 'ptok' });
    expect(listMyTastings()).toMatchObject([{ code: 'K7QF2M', roles: ['taster'] }]);
    await waitFor(() =>
      expect(fakeSockets.at(-1)?.options.auth).toEqual({
        code: 'K7QF2M',
        tokens: { participant: 'ptok' },
      }),
    );
  });

  it('uppercases a typed code and validates the fields', async () => {
    mockApi({});
    renderRoute('/join');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.getAllByText('Required.')).toHaveLength(3);
    await userEvent.type(screen.getByLabelText('Room code'), 'k7qf2m');
    expect(screen.getByLabelText('Room code')).toHaveValue('K7QF2M');
  });

  it('explains a wrong password', async () => {
    mockApi({ 'POST /rooms/K7QF2M/join': error(401, 'BAD_PASSWORD') });
    renderRoute('/join/K7QF2M');
    await fill('nope', 'Sigga');
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument();
  });

  it('points at the name field when the name is taken', async () => {
    mockApi({ 'POST /rooms/K7QF2M/join': error(409, 'NAME_TAKEN') });
    renderRoute('/join/K7QF2M');
    await fill('skal26', 'Jón');
    expect(await screen.findByText(/That name is already taken/)).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('sends people to the results when the tasting has finished', async () => {
    mockApi({ 'POST /rooms/K7QF2M/join': error(409, 'ROOM_FINISHED') });
    const { router } = renderRoute('/join/K7QF2M');
    await fill('skal26', 'Late');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/results'));
  });

  it('goes straight back in when this device already joined', async () => {
    setCredential('K7QF2M', 'participant', 'ptok');
    const { router } = renderRoute('/join/K7QF2M');
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/taste'));
  });
});
