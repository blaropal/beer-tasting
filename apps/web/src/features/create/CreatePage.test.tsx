import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import {
  getCreatorPasscode,
  getCredentials,
  getRoomPassword,
  listMyTastings,
  setCreatorPasscode,
} from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import { hostSnapshot, room } from '../../test/fixtures.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';
import { emptyBeer, emptyDraft, loadDraft, saveDraft } from './draft.ts';

beforeEach(async () => {
  await setLocale('en');
});

const next = (name: string) => userEvent.click(screen.getByRole('button', { name }));

async function addBeer(name: string, fields: { brewery?: string; abv?: string } = {}) {
  // Manual entry is folded away behind the Vínbúðin search.
  const open = screen.queryByRole('button', { name: '+ Add a beer by hand' });
  if (open) await userEvent.click(open);
  await userEvent.type(screen.getByLabelText('Name *'), name);
  if (fields.brewery) await userEvent.type(screen.getByLabelText('Brewery'), fields.brewery);
  if (fields.abv) await userEvent.type(screen.getByLabelText('ABV (%)'), fields.abv);
  await userEvent.click(screen.getByRole('button', { name: '+ Add beer' }));
}

describe('create wizard', () => {
  it('walks through all steps and creates the room', async () => {
    const { calls } = mockApi({
      'GET /creator': { status: 200, body: { passcodeRequired: false } },
      'POST /rooms': { status: 201, body: { code: 'K7QF2M', hostToken: 'tok' } },
    });
    const { router } = renderRoute('/create');

    // Details: nothing filled in yet.
    expect(await screen.findByRole('heading', { name: 'Details' })).toBeInTheDocument();
    await next('Beers');
    expect(screen.getAllByText('Required.').length).toBeGreaterThan(0);
    await userEvent.type(screen.getByLabelText('Name of the tasting'), 'Christmas beers');
    await userEvent.type(screen.getByLabelText('Password'), 'skal26');
    // The Christmas theme previews straight away.
    await userEvent.click(screen.getByRole('checkbox', { name: /^Christmas theme/ }));
    expect(document.documentElement.dataset.theme).toBe('christmas');
    await next('Beers');

    // Beers.
    expect(screen.getByRole('heading', { name: 'Beers' })).toBeInTheDocument();
    await addBeer('Lava', { brewery: 'Ölvisholt', abv: '9,4' });
    await addBeer('Úlfur IPA');
    expect(screen.getByText('2 beers')).toBeInTheDocument();
    expect(screen.getByText('Ölvisholt — 9,4%')).toBeInTheDocument();
    await next('Scoring');

    // Scoring: the template is prefilled; break and fix the total.
    expect(screen.getByText('Adds up to 100%')).toBeInTheDocument();
    const taste = screen.getByLabelText('Weight of criterion 3 in percent');
    await userEvent.clear(taste);
    await userEvent.type(taste, '10');
    expect(screen.getByText('40% left to assign')).toBeInTheDocument();
    await next('Order');
    expect(screen.getByText('The weights must add up to 100%.')).toBeInTheDocument();
    await userEvent.type(taste, '0'); // "100" → 150 total, 50% too much
    expect(screen.getByText('50% too much')).toBeInTheDocument();
    await userEvent.clear(taste);
    await userEvent.type(taste, '50');
    await next('Order');

    // Order: put Úlfur first, then switch to random.
    await userEvent.click(screen.getByRole('button', { name: 'Move Úlfur IPA up' }));
    const list = screen.getAllByRole('list').at(-1)!; // the first list is the step nav
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('Úlfur IPA'), expect.stringContaining('Lava')]);
    await userEvent.click(screen.getByLabelText('Random order'));
    await next('Create tasting');

    // The request.
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.headers['x-creator-passcode']).toBeUndefined();
    expect(post?.body).toMatchObject({
      name: 'Christmas beers',
      password: 'skal26',
      orderMode: 'RANDOM',
      theme: 'CHRISTMAS',
      beers: [
        { name: 'Úlfur IPA', source: 'MANUAL' },
        { name: 'Lava', brewery: 'Ölvisholt', abv: 9.4 },
      ],
      criteria: [
        { name: 'Appearance', weight: 25 },
        { name: 'Aroma', weight: 25 },
        { name: 'Taste', weight: 50 },
      ],
    });

    // Afterwards: on the dashboard, with credentials remembered and the draft gone.
    await waitFor(() => expect(router.state.location.pathname).toBe('/room/K7QF2M/host'));
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    lastSocket().serverSnapshot(hostSnapshot({ room: room({ name: 'Christmas beers' }) }));
    expect(await screen.findByText('K7QF2M')).toBeInTheDocument();
    expect(getCredentials('K7QF2M')).toEqual({ host: 'tok' });
    expect(getRoomPassword('K7QF2M')).toBe('skal26');
    expect(listMyTastings()).toMatchObject([{ code: 'K7QF2M', roles: ['host'], status: 'LOBBY' }]);
    expect(loadDraft()).toBeNull();
  });

  it('keeps the draft when the page is reloaded', async () => {
    mockApi({ 'GET /creator': { status: 200, body: { passcodeRequired: false } } });
    const first = renderRoute('/create');
    await userEvent.type(await screen.findByLabelText('Name of the tasting'), 'Kept');
    first.unmount();

    renderRoute('/create');
    expect(await screen.findByLabelText('Name of the tasting')).toHaveValue('Kept');
  });

  it('shows the search first and opens manual entry on request', async () => {
    mockApi({ 'GET /creator': { status: 200, body: { passcodeRequired: false } } });
    saveDraft({ ...emptyDraft((k) => k), name: 'X', password: 'abcd' });
    renderRoute('/create');
    await screen.findByRole('button', { name: 'Beers' });
    await next('Beers');

    expect(screen.getByLabelText('Search Vínbúðin')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name *')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '+ Add a beer by hand' }));
    expect(screen.getByLabelText('Name *')).toHaveFocus();

    // Stays open for the next beer, until closed.
    await addBeer('Heimabrugg');
    expect(screen.getByLabelText('Name *')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByLabelText('Name *')).not.toBeInTheDocument();

    // Editing a beer opens the form, and saving folds it away again.
    await userEvent.click(screen.getByRole('button', { name: 'Edit Heimabrugg' }));
    expect(screen.getByLabelText('Name *')).toHaveValue('Heimabrugg');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.queryByLabelText('Name *')).not.toBeInTheDocument();
  });

  it('can edit and remove beers', async () => {
    mockApi({ 'GET /creator': { status: 200, body: { passcodeRequired: false } } });
    saveDraft({ ...emptyDraft((k) => k), name: 'X', password: 'abcd' });
    renderRoute('/create');
    await screen.findByRole('button', { name: 'Beers' });
    await next('Beers');

    await addBeer('Lavva');
    await userEvent.click(screen.getByRole('button', { name: 'Edit Lavva' }));
    const name = screen.getByLabelText('Name *');
    await userEvent.clear(name);
    await userEvent.type(name, 'Lava');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Lava')).toBeInTheDocument();
    expect(screen.queryByText('Lavva')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Remove Lava' }));
    expect(screen.getByText('No beers yet.')).toBeInTheDocument();
    await next('Scoring');
    expect(screen.getByText('Add at least one beer.')).toBeInTheDocument();
  });
});

describe('creator passcode', () => {
  it('asks for the passcode once and remembers it', async () => {
    const { calls } = mockApi({
      'GET /creator': { status: 200, body: { passcodeRequired: true } },
      'POST /creator/verify': (req) =>
        (req.body as { passcode: string }).passcode === 'humla'
          ? { status: 204 }
          : { status: 401, body: { error: { code: 'BAD_CREATOR_PASSCODE', message: 'no' } } },
    });
    renderRoute('/create');

    const field = await screen.findByLabelText('Passcode');
    await userEvent.type(field, 'nope');
    await next('Continue');
    expect(await screen.findByText('Wrong passcode.')).toBeInTheDocument();

    await userEvent.clear(field);
    await userEvent.type(field, 'humla');
    await next('Continue');
    expect(await screen.findByRole('heading', { name: 'Details' })).toBeInTheDocument();
    expect(getCreatorPasscode()).toBe('humla');
    expect(calls.filter((c) => c.path === '/creator/verify')).toHaveLength(2);
  });

  it('sends the stored passcode and asks again if the server rejects it', async () => {
    setCreatorPasscode('old');
    saveDraft({
      ...emptyDraft((k) => k),
      name: 'X',
      password: 'abcd',
      beers: [{ ...emptyBeer(), name: 'Lava' }],
    });
    const { calls } = mockApi({
      'GET /creator': { status: 200, body: { passcodeRequired: true } },
      'POST /rooms': {
        status: 401,
        body: { error: { code: 'BAD_CREATOR_PASSCODE', message: 'no' } },
      },
    });
    renderRoute('/create');

    await screen.findByRole('button', { name: 'Beers' });
    await next('Beers');
    await next('Scoring');
    await next('Order');
    await next('Create tasting');

    expect(await screen.findByLabelText('Passcode')).toBeInTheDocument();
    expect(screen.getByText('Wrong passcode.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.headers['x-creator-passcode']).toBe('old');
    expect(getCreatorPasscode()).toBeNull();
    expect(loadDraft()?.beers).toHaveLength(1); // nothing lost
  });
});
