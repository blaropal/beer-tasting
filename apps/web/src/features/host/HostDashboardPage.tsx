import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { hostSnapshotSchema, type HostSnapshot } from '@beer/shared';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { ApiRequestError, apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import { getCredentials, getRoomPassword, rememberTasting } from '../../lib/storage.ts';
import { buildHostLink, consumeHostFragment } from './hostAccess.ts';

/**
 * The host dashboard (DESIGN.md §11.3), shown on the shared screen.
 * Milestone 3: the lobby with the room setup. Tasters, QR code and the
 * tasting itself are added in milestones 4–6.
 */
export function HostDashboardPage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const location = useLocation();
  const navigate = useNavigate();

  // A host link's fragment is consumed before the first fetch.
  const [hadFragment] = useState(() => consumeHostFragment(code, location.hash));
  useEffect(() => {
    if (hadFragment) void navigate(location.pathname, { replace: true });
  }, [hadFragment, location.pathname, navigate]);

  const token = getCredentials(code).host;
  const snapshot = useQuery({
    queryKey: ['room', code, 'host'],
    queryFn: () => apiJson(`/rooms/${code}/snapshot`, hostSnapshotSchema, { token: token ?? '' }),
    enabled: token !== undefined,
  });

  useEffect(() => {
    if (snapshot.data) {
      const { name, status } = snapshot.data.room;
      rememberTasting({ code, name, status, role: 'host' });
    }
  }, [snapshot.data, code]);

  const noAccess =
    token === undefined ||
    (snapshot.error instanceof ApiRequestError && snapshot.error.code === 'UNAUTHORIZED');

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-16 lg:py-12">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule pb-5">
        <span className="text-lg font-medium">{snapshot.data?.room.name ?? t('app.name')}</span>
        {snapshot.data && <span className="font-mono text-sm text-muted">{t('host.waiting')}</span>}
        <span className="flex-1" />
        <LanguageToggle />
      </header>

      {noAccess ? (
        <div className="mt-10 flex flex-col gap-4">
          <p className="text-lg">{t('host.noAccess')}</p>
          <Link to="/">← {t('notFound.home')}</Link>
        </div>
      ) : snapshot.isPending ? (
        <p className="mt-10 text-muted">{t('host.loading')}</p>
      ) : snapshot.isError ? (
        <p role="alert" className="mt-10 text-accent">
          {errorMessage(t, snapshot.error)}
        </p>
      ) : (
        <Lobby snapshot={snapshot.data} token={token} />
      )}
    </div>
  );
}

function Lobby({ snapshot, token }: { snapshot: HostSnapshot; token: string }) {
  const { t } = useTranslation();
  const { code } = snapshot.room;
  const password = getRoomPassword(code);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyHostLink() {
    const link = buildHostLink(window.location.origin, code, token, password);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt(t('host.copyHostLink'), link);
    }
  }

  const summary = [
    t('host.beersCount', { count: snapshot.beers.length }),
    snapshot.room.orderMode === 'RANDOM' ? t('host.orderRandom') : t('host.orderManual'),
    t('host.criteriaCount', { count: snapshot.criteria.length }),
  ].join(', ');

  return (
    <main className="flex flex-1 flex-col gap-10 pt-8 lg:flex-row lg:gap-0">
      <section className="flex flex-col gap-7 lg:flex-[7] lg:pr-16">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-sm text-muted">{t('host.roomCode')}</span>
          <span className="font-display text-8xl leading-[0.85] font-extrabold tracking-wide sm:text-[11rem] lg:text-[13.75rem]">
            {code}
          </span>
        </div>
        <div className="flex flex-wrap items-baseline gap-4">
          <span className="w-20 font-mono text-sm text-muted">{t('host.password')}</span>
          {password ? (
            <>
              <span className="font-mono text-2xl tracking-widest">
                {showPassword ? password : '••••••'}
              </span>
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="min-h-11 text-accent underline underline-offset-4"
              >
                {showPassword ? t('host.hide') : t('host.show')}
              </button>
            </>
          ) : (
            <span className="text-muted">{t('host.passwordUnavailable')}</span>
          )}
        </div>
        <div className="mt-auto flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => void copyHostLink()}
            className="flex h-10 items-center rounded-sm border border-border px-4 font-medium hover:border-text-2"
          >
            {copied ? t('host.copied') : t('host.copyHostLink')}
          </button>
          <p className="max-w-md text-sm text-muted">{t('host.hostLinkHint')}</p>
        </div>
      </section>

      <section className="flex flex-col lg:flex-[5] lg:border-l lg:border-rule lg:pl-12">
        <div className="flex items-baseline justify-between pb-3">
          <h1 className="font-display text-4xl font-extrabold uppercase">{t('host.tasters')}</h1>
          <span className="font-mono text-muted">0</span>
        </div>
        <p className="border-t border-rule pt-3 text-muted">{t('host.noTasters')}</p>

        <h2 className="mt-8 pb-2 font-mono text-sm font-normal text-muted">{t('host.lineup')}</h2>
        <ol className="border-b border-rule">
          {snapshot.beers.map((beer, i) => (
            <li key={beer.id} className="flex min-h-11 items-center gap-4 border-t border-rule">
              <span className="w-7 font-mono text-sm text-faint">
                {snapshot.room.orderMode === 'RANDOM' ? '—' : String(i + 1).padStart(2, '0')}
              </span>
              <span className="truncate">{beer.name}</span>
            </li>
          ))}
        </ol>

        <div className="flex-1" />
        <p className="pt-6 pb-4 font-mono text-sm text-muted">{summary}</p>
        <button
          type="button"
          disabled
          className="flex h-18 items-center justify-between rounded-sm bg-accent px-6 text-xl font-semibold text-on-accent disabled:bg-surface disabled:text-muted"
        >
          {t('host.start')}
          <span aria-hidden="true">→</span>
        </button>
      </section>
    </main>
  );
}
