import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TasterSnapshot } from '@beer/shared';
import { setLocale } from '../../i18n/index.ts';
import { setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import { allScores, criteria, tasterRoundOpen } from '../../test/fixtures.ts';
import { renderRoute } from '../../test/render.tsx';

beforeEach(async () => {
  await setLocale('en');
  setCredential('K7QF2M', 'participant', 'ptok');
});

async function show(snapshot: TasterSnapshot) {
  const view = renderRoute('/room/K7QF2M/taste');
  await waitFor(() => expect(fakeSockets).toHaveLength(1));
  lastSocket().serverSnapshot(snapshot);
  return view;
}

const slider = (name: string) => screen.getByRole('slider', { name });

describe('scoring', () => {
  it('starts with every criterion unscored and submits a complete sheet', async () => {
    await show(tasterRoundOpen());
    expect(await screen.findByRole('heading', { name: 'Lava' })).toBeInTheDocument();
    expect(screen.getByText('Beer 01 / 03')).toBeInTheDocument();
    expect(slider('Bragð')).toHaveAttribute('aria-valuetext', 'Not scored');
    const submit = screen.getByRole('button', { name: /Submit/ });
    expect(submit).toBeDisabled();
    expect(submit).toHaveTextContent('0/5 scored');

    const values = [8, 7.5, 8, 7, 8];
    criteria.forEach((c, i) => fireEvent.change(slider(c.name), { target: { value: values[i] } }));
    // 0.8 + 1.875 + 3.2 + 0.7 + 1.2 = 7.775
    expect(screen.getByText('7.78')).toBeInTheDocument();
    const comment = screen.getByLabelText(/^Comment — shown on the TV/);
    expect(comment).toHaveAttribute('maxLength', '80');
    await userEvent.type(comment, 'Grapefruit');
    await userEvent.click(submit);

    expect(lastSocket().sent).toEqual([
      {
        name: 'taster:submitSheet',
        payload: {
          roundIndex: 0,
          scores: Object.fromEntries(criteria.map((c, i) => [c.id, values[i]])),
          note: 'Grapefruit',
        },
      },
    ]);
  });

  it('keeps the private note in rooms from before shared comments', async () => {
    const open = tasterRoundOpen();
    await show({ ...open, room: { ...open.room, sharedComments: false } });
    expect(await screen.findByLabelText(/^Note — only you see this/)).toHaveAttribute(
      'maxLength',
      '500',
    );
  });

  it('counts a tap on the untouched thumb as a score', async () => {
    await show(tasterRoundOpen());
    fireEvent.click(await screen.findByRole('slider', { name: 'Útlit' }));
    expect(slider('Útlit')).toHaveAttribute('aria-valuetext', '5.5');
  });

  it('keeps unsent scores across a reload', async () => {
    const first = await show(tasterRoundOpen());
    fireEvent.change(await screen.findByRole('slider', { name: 'Ilmur' }), {
      target: { value: 9 },
    });
    first.unmount();
    fakeSockets.length = 0;

    await show(tasterRoundOpen());
    expect(await screen.findByRole('slider', { name: 'Ilmur' })).toHaveAttribute(
      'aria-valuetext',
      '9.0',
    );
  });

  it('shows the submitted sheet, and lets the taster edit it until the reveal', async () => {
    await show(tasterRoundOpen({ mySheet: { scores: allScores(8), note: 'Pine', total: 8 } }));
    expect(await screen.findByRole('heading', { name: 'Submitted' })).toBeInTheDocument();
    expect(screen.getByText('Pine')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(slider('Bragð')).toHaveAttribute('aria-valuetext', '8.0');
    expect(screen.getByRole('button', { name: /Submit/ })).toBeEnabled();
  });

  it('tells tasters when the host reopened the round', async () => {
    await show(
      tasterRoundOpen({
        reopened: true,
        mySheet: { scores: allScores(8), note: null, total: 8 },
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('The host reopened this round');
  });
});

describe('round result', () => {
  it("shows the taster's own scores next to the group's", async () => {
    await show(
      tasterRoundOpen({
        status: 'REVEALED',
        mySheet: { scores: allScores(8), note: 'Pine', total: 8 },
        result: { score: 7.25, criterionAverages: allScores(7.25), sheetCount: 4 },
      }),
    );
    expect(await screen.findByText('8.00')).toBeInTheDocument();
    expect(screen.getByText('7.25')).toBeInTheDocument();
    expect(screen.getByText('Group, 4 scores')).toBeInTheDocument();
    expect(screen.getByText('Pine')).toBeInTheDocument();
    expect(screen.getByText(/Everyone's scores are on the big screen/)).toBeInTheDocument();
  });
});

describe('screen wake lock', () => {
  it('is requested while in the tasting', async () => {
    const request = vi.fn(async () => ({ release: async () => {} }));
    vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } });
    await show(tasterRoundOpen());
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
  });
});
