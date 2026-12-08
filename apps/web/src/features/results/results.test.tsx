import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type FinalResults, type RankingEntry, type ResultsSnapshot } from '@beer/shared';
import { setLocale } from '../../i18n/index.ts';
import { setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import {
  allScores,
  criteria,
  hostSnapshot,
  participant,
  room,
  tasterSnapshot,
} from '../../test/fixtures.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';
import { Podium } from './Podium.tsx';

beforeEach(async () => {
  await setLocale('en');
});

const entry = (beerId: string, name: string, rank: number | null, score: number | null) =>
  ({
    beerId,
    name,
    brewery: `${name} brewery`,
    rank,
    score,
    criterionAverages: allScores(score ?? 0),
    sheetCount: 2,
  }) satisfies RankingEntry;

const results: FinalResults = {
  ranking: [
    entry('a', 'Lava', 1, 8.42),
    entry('b', 'Úlfur', 2, 7.78),
    entry('c', 'Einstök', 3, 7.61),
  ],
  sheets: [
    {
      beerId: 'a',
      sheets: [
        { participantId: 'p-jon', scores: allScores(8.5), total: 8.5, comment: 'Smoky and warm' },
        { participantId: 'p-sigga', scores: allScores(8), total: 8, comment: null },
      ],
    },
  ],
  awards: [
    {
      kind: 'MOST_GENEROUS',
      tasters: [{ id: 'p-jon', name: 'Jón' }],
      beer: null,
      style: null,
      value: 1.25,
      detail: null,
    },
    {
      kind: 'STYLE_FAN',
      tasters: [{ id: 'p-sigga', name: 'Sigga' }],
      beer: null,
      style: 'STOUT_PORTER',
      value: 0.8,
      detail: null,
    },
    {
      kind: 'LONE_CHAMPION',
      tasters: [{ id: 'p-sigga', name: 'Sigga' }],
      beer: { id: 'a', name: 'Lava' },
      style: null,
      value: 9.5,
      detail: 6.25,
    },
  ],
};

const stepNames = () =>
  within(screen.getByRole('list', { name: 'Podium' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('podium', () => {
  it('shows 2nd, 1st, 3rd from left to right', () => {
    render(<Podium ranking={results.ranking} />);
    expect(stepNames()).toEqual([
      expect.stringMatching(/Úlfur.*2$/),
      expect.stringMatching(/Lava.*1$/),
      expect.stringMatching(/Einstök.*3$/),
    ]);
  });

  it('puts tied beers on the same step', () => {
    render(
      <Podium
        ranking={[entry('a', 'Lava', 1, 8), entry('b', 'Úlfur', 1, 8), entry('c', 'Einstök', 3, 7)]}
      />,
    );
    expect(stepNames()).toEqual([
      expect.stringMatching(/Lava.*Úlfur.*1$/),
      expect.stringMatching(/Einstök.*3$/),
    ]);
  });

  it('adapts to small lineups', () => {
    const { rerender } = render(<Podium ranking={results.ranking.slice(0, 2)} />);
    expect(stepNames()).toHaveLength(2);
    rerender(<Podium ranking={results.ranking.slice(0, 1)} />);
    expect(screen.queryByRole('list', { name: 'Podium' })).not.toBeInTheDocument();
  });
});

describe('final results on the dashboard', () => {
  it('shows the podium and the full ranking', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    renderRoute('/room/K7QF2M/host');
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    lastSocket().serverSnapshot(
      hostSnapshot({ room: room({ status: 'FINISHED' }), results, participants: [participant()] }),
    );
    expect(await screen.findByRole('heading', { name: 'Final standings' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Podium' })).toBeInTheDocument();
    const ranking = screen.getByRole('region', { name: 'Full ranking' });
    const rows = within(within(ranking).getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^01Lava.*8\.42/),
      expect.stringMatching(/^02Úlfur.*7\.78/),
      expect.stringMatching(/^03Einstök.*7\.61/),
    ]);
    // The per-beer score sheets follow the awards, folded away.
    expect(screen.getByRole('heading', { name: 'Scores by beer' })).toBeInTheDocument();
    // The table waits for the podium so it can't spoil the winner; the awards come last.
    expect(screen.getByRole('region', { name: 'Full ranking' }).style.animationDelay).toBe(
      '3400ms',
    );

    const awards = within(screen.getByRole('region', { name: 'Awards' })).getAllByRole('listitem');
    expect(awards.map((a) => a.textContent)).toEqual([
      'Most generousJón+1.3 above the group average',
      'Stout & porter: biggest fanSigga+0.8 above the group average on this style',
      'Lone championSiggaGave Lava 9.5, the group 6.3',
    ]);
  });

  it('lets the host download the scores as Excel', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    const { calls } = mockApi({
      'GET /rooms/K7QF2M/export.xlsx?lang=en': { status: 200, body: 'x' },
    });
    const createObjectURL = vi.fn(() => 'blob:export');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderRoute('/room/K7QF2M/host');
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    lastSocket().serverSnapshot(
      hostSnapshot({ room: room({ status: 'FINISHED' }), results, participants: [participant()] }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Download as Excel/ }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(calls[0]?.headers.authorization).toBe('Bearer tok');
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('k7qf2m.xlsx');
    click.mockRestore();
  });
});

describe('final results on the phone', () => {
  it("shows the group's ranking next to the taster's own scores and notes", async () => {
    setCredential('K7QF2M', 'participant', 'ptok');
    renderRoute('/room/K7QF2M/taste');
    await waitFor(() => expect(fakeSockets).toHaveLength(1));
    lastSocket().serverSnapshot(
      tasterSnapshot({
        room: room({ status: 'FINISHED' }),
        final: {
          ranking: results.ranking.map(({ criterionAverages: _omit, ...r }) => r),
          mine: [
            { beerId: 'a', scores: allScores(9), total: 9, note: 'Smoky' },
            { beerId: 'b', scores: allScores(6), total: 6, note: null },
          ],
          personal: {
            vsOthers: -0.5,
            favouriteStyle: 'IPA',
            tasteTwin: { id: 'p-sigga', name: 'Sigga' },
          },
        },
      }),
    );
    const favourite = await screen.findByText(
      (_, el) =>
        el?.tagName === 'P' && el.textContent === 'Your favourite, Lava, also won the group vote.',
    );
    // The beer's name stands out in the accent colour.
    expect(within(favourite).getByText('Lava', { selector: 'strong' })).toHaveClass('text-accent');
    expect(screen.getByText('9.00')).toBeInTheDocument();
    expect(screen.getByText('6.00')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Lava', { selector: 'span' }));
    expect(screen.getByText('Smoky')).toBeVisible();
    expect(screen.getAllByText('9.0').length).toBe(criteria.length);

    // Personal facts; the awards are for the big screen only.
    expect(screen.getByRole('heading', { name: 'About your taste' })).toBeInTheDocument();
    expect(screen.getByText('Compared with the group: −0.5 on average')).toBeInTheDocument();
    expect(screen.getByText('Your favourite style: IPA')).toBeInTheDocument();
    expect(screen.getByText('Your taste twin: Sigga')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Awards' })).not.toBeInTheDocument();
  });
});

describe('results page', () => {
  const snapshot: ResultsSnapshot = {
    role: 'results',
    room: room({ status: 'FINISHED' }),
    criteria,
    participants: [
      { id: 'p-jon', displayName: 'Jón' },
      { id: 'p-sigga', displayName: 'Sigga' },
    ],
    results,
  };

  it('asks for the password and shows the podium, ranking and score sheets', async () => {
    const { calls } = mockApi({
      'POST /rooms/K7QF2M/results': (req) =>
        (req.body as { password: string }).password === 'skal26'
          ? { status: 200, body: snapshot }
          : { status: 401, body: { error: { code: 'BAD_PASSWORD', message: 'no' } } },
    });
    renderRoute('/room/k7qf2m/results');

    await userEvent.type(await screen.findByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: /Show results/ }));
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Password'));
    await userEvent.type(screen.getByLabelText('Password'), 'skal26');
    await userEvent.click(screen.getByRole('button', { name: /Show results/ }));
    expect(await screen.findByRole('list', { name: 'Podium' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Scores by beer' })).toBeInTheDocument();
    await userEvent.click(screen.getAllByText('Lava').at(-1)!);
    expect(screen.getByRole('rowheader', { name: 'Sigga' })).toBeVisible();
    expect(calls).toHaveLength(2);
    // Opened with the password only: no host token, so no export.
    expect(screen.queryByRole('button', { name: /Download as Excel/ })).not.toBeInTheDocument();
  });

  it('opens straight away for this room’s host', async () => {
    setCredential('K7QF2M', 'host', 'tok');
    const { calls } = mockApi({ 'POST /rooms/K7QF2M/results': { status: 200, body: snapshot } });
    renderRoute('/room/K7QF2M/results');
    expect(await screen.findByRole('list', { name: 'Podium' })).toBeInTheDocument();
    expect(calls[0]?.headers.authorization).toBe('Bearer tok');
  });

  it('opens with the password typed on the join page for a finished tasting', async () => {
    const { calls } = mockApi({
      'POST /rooms/K7QF2M/join': {
        status: 409,
        body: { error: { code: 'ROOM_FINISHED', message: 'done' } },
      },
      'POST /rooms/K7QF2M/results': { status: 200, body: snapshot },
    });
    renderRoute('/join/K7QF2M');
    await userEvent.type(screen.getByLabelText('Password'), 'skal26');
    await userEvent.type(screen.getByLabelText('Your name'), 'Late');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));

    expect(await screen.findByRole('list', { name: 'Podium' })).toBeInTheDocument();
    expect(calls.at(-1)?.body).toEqual({ password: 'skal26' });
  });
});
