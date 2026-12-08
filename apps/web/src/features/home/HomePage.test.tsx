import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../i18n/index.ts';
import { rememberTasting } from '../../lib/storage.ts';
import { routes } from '../../routes.tsx';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('home page', () => {
  beforeEach(async () => {
    await setLocale('is');
  });

  it('renders in Icelandic by default', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bjórsmökkun');
    expect(screen.getByRole('link', { name: /Stofna smökkun/ })).toHaveAttribute('href', '/create');
    // No tastings on this device yet: the list is left out entirely.
    expect(screen.queryByText('Mínar smakkanir')).not.toBeInTheDocument();
  });

  it('switches language, remembers it and updates <html lang>', async () => {
    renderAt('/');
    await userEvent.click(screen.getByRole('button', { name: 'EN' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Beer Tasting');
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('beer-tasting:locale')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('lists remembered tastings with a link back into the room', () => {
    rememberTasting(
      { code: 'K7QF2M', name: 'Jólabjórsmökkun 2026', status: 'IN_PROGRESS', role: 'host' },
      new Date('2026-12-07T20:00:00Z'),
    );
    renderAt('/');
    const link = screen.getByRole('link', { name: /Jólabjórsmökkun 2026/ });
    expect(link).toHaveAttribute('href', '/room/K7QF2M/host');
    expect(link).toHaveTextContent('stjórnandi');
    expect(link).toHaveTextContent('í gangi');
  });

  it('shows a not-found page for unknown routes', () => {
    renderAt('/nowhere');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Síða fannst ekki');
  });
});
