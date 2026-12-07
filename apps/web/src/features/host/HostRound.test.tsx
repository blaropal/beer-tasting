import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { setCredential } from '../../lib/storage.ts';
import { fakeSockets, lastSocket } from '../../test/fakeSocket.ts';
import {
  hostRoundOpen,
  hostRoundRevealed,
  hostSnapshot,
  participant,
} from '../../test/fixtures.ts';
import { renderRoute } from '../../test/render.tsx';
import type { HostSnapshot } from '@beer/shared';

beforeEach(async () => {
  await setLocale('en');
  setCredential('K7QF2M', 'host', 'tok');
});

async function show(snapshot: HostSnapshot) {
  renderRoute('/room/K7QF2M/host');
  await waitFor(() => expect(fakeSockets).toHaveLength(1));
  lastSocket().serverSnapshot(snapshot);
}

describe('lobby start', () => {
  it('starts the tasting once someone has joined', async () => {
    await show(hostSnapshot());
    expect(await screen.findByRole('button', { name: /Start tasting/ })).toBeDisabled();

    lastSocket().serverSnapshot(hostSnapshot({ participants: [participant()] }));
    await userEvent.click(screen.getByRole('button', { name: /Start tasting/ }));
    expect(lastSocket().sent).toEqual([{ name: 'host:start', payload: {} }]);
  });
});

describe('round open', () => {
  it('shows the beer and who has scored, never values', async () => {
    await show(hostRoundOpen());
    expect(await screen.findByRole('heading', { name: 'Lava' })).toBeInTheDocument();
    expect(screen.getByText('No. 01')).toBeInTheDocument();
    expect(screen.getByText('Beer 01 of 03')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    const list = within(screen.getAllByRole('list')[0]!);
    expect(list.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Jónsubmitted',
      'Siggaoffline',
      'Ariscoring…',
    ]);
  });

  it('asks before revealing with scores missing, then forces the reveal', async () => {
    await show(hostRoundOpen());
    await userEvent.click(await screen.findByRole('button', { name: /Reveal now/ }));
    expect(screen.getByText('Reveal without 2 scores?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reveal' }));
    expect(lastSocket().sent).toEqual([
      { name: 'host:reveal', payload: { roundIndex: 0, force: true } },
    ]);
  });

  it('offers a plain reveal once everyone is in', async () => {
    await show(hostRoundOpen({ allSubmitted: true }));
    await userEvent.click(await screen.findByRole('button', { name: /All in — Reveal!/ }));
    expect(lastSocket().sent).toEqual([
      { name: 'host:reveal', payload: { roundIndex: 0, force: false } },
    ]);
  });

  it('cannot reveal before anyone has scored', async () => {
    const snapshot = hostRoundOpen();
    snapshot.tasting!.round!.submittedBy = [];
    await show(snapshot);
    expect(await screen.findByRole('button', { name: /Reveal now/ })).toBeDisabled();
    expect(screen.getByText('Nobody has scored yet.')).toBeInTheDocument();
  });

  it('shows why a command failed', async () => {
    await show(hostRoundOpen({ allSubmitted: true }));
    lastSocket().respond = () => ({
      ok: false,
      error: { code: 'ROUND_MISMATCH', message: 'stale' },
    });
    await userEvent.click(await screen.findByRole('button', { name: /All in/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The screen was out of date. Try again.',
    );
  });
});

describe('round revealed', () => {
  it('shows the score sheet with an average row and who did not score', async () => {
    await show(hostRoundRevealed());
    expect(await screen.findByText('7.50', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/Average of 2 scores\. Ari did not score\./)).toBeInTheDocument();

    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => r.textContent?.replace(/\s+/g, ' '))).toEqual([
      expect.stringMatching(/^Taster.*Total$/),
      'Jón8.08.08.08.08.08.00',
      'Sigga7.07.07.07.07.07.00',
      'Ari––––––',
      'Average7.57.57.57.57.57.50',
    ]);
    expect(screen.getByText('Next up')).toBeInTheDocument();
    expect(screen.getByText('Úlfur IPA')).toBeInTheDocument();
  });

  it('formats numbers for Icelandic', async () => {
    await setLocale('is');
    await show(hostRoundRevealed());
    expect(await screen.findByText('7,50', { selector: 'span' })).toBeInTheDocument();
  });

  it('reopens and moves to the next beer', async () => {
    await show(hostRoundRevealed());
    await userEvent.click(await screen.findByRole('button', { name: 'Reopen round' }));
    await userEvent.click(screen.getByRole('button', { name: /Next beer/ }));
    expect(lastSocket().sent).toEqual([
      { name: 'host:reopen', payload: { roundIndex: 0 } },
      { name: 'host:nextBeer', payload: { roundIndex: 0 } },
    ]);
  });

  it('offers the final results after the last beer', async () => {
    await show(hostRoundRevealed({ remainingCount: 0, nextUpBeerId: null, canRevealFinal: true }));
    expect(screen.queryByRole('button', { name: /Next beer/ })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /Reveal final results/ }));
    expect(lastSocket().sent).toEqual([{ name: 'host:revealFinal', payload: {} }]);
  });
});
