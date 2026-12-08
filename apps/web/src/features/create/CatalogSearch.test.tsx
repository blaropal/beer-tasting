import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogBeer } from '@beer/shared';
import { BeerImage } from '../../components/BeerImage.tsx';
import { setLocale } from '../../i18n/index.ts';
import { mockApi, renderRoute } from '../../test/render.tsx';
import { emptyDraft, loadDraft, saveDraft } from './draft.ts';

const lava: CatalogBeer = {
  source: 'VINBUDIN',
  externalId: '62748',
  name: 'Ölvisholt Lava Smoked Imperial Stout',
  brewery: 'Ölvisholt ehf.',
  style: 'Imperial Stout',
  abv: 9.4,
  volumeMl: 330,
  country: 'Ísland',
  description: null,
  imageUrl: 'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/medium/62748_r.jpg',
  available: true,
};

beforeEach(async () => {
  await setLocale('en');
  saveDraft({ ...emptyDraft((k) => k), name: 'X', password: 'abcd' });
});

async function openBeersStep(handlers: Parameters<typeof mockApi>[0]) {
  const api = mockApi({
    'GET /creator': { status: 200, body: { passcodeRequired: false } },
    ...handlers,
  });
  renderRoute('/create');
  await userEvent.click(await screen.findByRole('button', { name: 'Beers' }));
  return api;
}

describe('catalog search in the create wizard', () => {
  it('adds a Vínbúðin beer with its details and prevents adding it twice', async () => {
    await openBeersStep({
      'GET /catalog/search?q=lava': {
        status: 200,
        body: { beers: [lava], syncedAt: '2026-12-07T06:00:00.000Z' },
      },
    });
    await userEvent.type(screen.getByLabelText('Search Vínbúðin'), 'lava');
    expect(
      await screen.findByText('Ölvisholt ehf. — Imperial Stout — 9.4% — 330 ml'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Data from Vínbúðin')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: `Add ${lava.name}` }));
    expect(screen.getByText('1 beer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Added' })).toBeDisabled();
    expect(loadDraft()?.beers[0]).toMatchObject({
      name: lava.name,
      brewery: 'Ölvisholt ehf.',
      abv: '9.4',
      source: 'VINBUDIN',
      externalId: '62748',
      imageUrl: lava.imageUrl,
    });
  });

  it('says when nothing matches', async () => {
    await openBeersStep({
      'GET /catalog/search?q=zzz': {
        status: 200,
        body: { beers: [], syncedAt: '2026-12-07T06:00:00.000Z' },
      },
    });
    await userEvent.type(screen.getByLabelText('Search Vínbúðin'), 'zzz');
    expect(await screen.findByText('No beers found.')).toBeInTheDocument();
  });

  it('points to manual entry when there is no catalog', async () => {
    await openBeersStep({
      'GET /catalog/search?q=lava': { status: 200, body: { beers: [], syncedAt: null } },
    });
    await userEvent.type(screen.getByLabelText('Search Vínbúðin'), 'lava');
    expect(await screen.findByText(/Beer search is unavailable/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add a beer by hand' }));
    expect(screen.getByLabelText('Name *')).toHaveFocus();
  });

  it('waits for two characters before searching', async () => {
    const { calls } = await openBeersStep({});
    await userEvent.type(screen.getByLabelText('Search Vínbúðin'), 'l');
    await new Promise((r) => setTimeout(r, 350));
    expect(calls.filter((c) => c.path.startsWith('/catalog'))).toEqual([]);
  });
});

describe('BeerImage', () => {
  it('loads Vínbúðin photos through the cleaning endpoint, without a white panel', async () => {
    await setLocale('en');
    render(<BeerImage url={lava.imageUrl} alt="Lava" />);
    const img = screen.getByRole('img', { name: 'Lava' });
    expect(img).toHaveAttribute('src', '/api/images/vinbudin/62748');
    expect(img.parentElement?.className).not.toContain('bg-[#ffffff]');
  });

  it('keeps a light panel behind other images', async () => {
    await setLocale('en');
    render(<BeerImage url="https://example.test/x.jpg" alt="Other" />);
    const img = screen.getByRole('img', { name: 'Other' });
    expect(img).toHaveAttribute('src', 'https://example.test/x.jpg');
    expect(img.parentElement?.className).toContain('bg-[#ffffff]');
  });

  it('falls back to a placeholder when the image is missing or broken', async () => {
    await setLocale('en');
    const { rerender } = render(<BeerImage url="https://example.test/x.jpg" alt="Lava" />);
    fireEvent.error(screen.getByRole('img', { name: 'Lava' }));
    expect(screen.getByRole('img', { name: 'No image' })).toBeInTheDocument();
    rerender(<BeerImage url={null} alt="Lava" />);
    expect(screen.getByRole('img', { name: 'No image' })).toBeInTheDocument();
  });
});
