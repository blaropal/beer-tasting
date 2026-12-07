import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { useRoomConnection } from '../../lib/socket.ts';
import { getCredentials, rememberTasting } from '../../lib/storage.ts';
import { consumeHostFragment } from './hostAccess.ts';
import { HostLobby } from './HostLobby.tsx';
import { HostRound } from './HostRound.tsx';
import { FinalResultsView } from '../results/FinalResultsView.tsx';

/**
 * The host dashboard (DESIGN.md §11.3), shown on the shared screen. Kept
 * live over Socket.IO; each room status has its own view.
 */
export function HostDashboardPage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const location = useLocation();
  const navigate = useNavigate();

  // A host link's fragment is consumed before connecting.
  const [hadFragment] = useState(() => consumeHostFragment(code, location.hash));
  useEffect(() => {
    if (hadFragment) void navigate(location.pathname, { replace: true });
  }, [hadFragment, location.pathname, navigate]);

  const token = getCredentials(code).host;
  const connection = useRoomConnection(code, { host: token });
  const snapshot = connection.host;

  useEffect(() => {
    if (snapshot) {
      const { name, status } = snapshot.room;
      rememberTasting({ code, name, status, role: 'host' });
    }
  }, [snapshot, code]);

  const noAccess = token === undefined || connection.error !== null;

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-16 lg:py-12">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule pb-5">
        <span className="text-lg font-medium">{snapshot?.room.name ?? t('app.name')}</span>
        {snapshot?.room.status === 'LOBBY' && (
          <span className="font-mono text-sm text-muted">{t('host.waiting')}</span>
        )}
        {snapshot?.tasting?.progress && (
          <span className="font-mono text-sm text-muted">
            {t('host.beerOf', {
              position: String(snapshot.tasting.progress.position).padStart(2, '0'),
              total: String(snapshot.tasting.progress.total).padStart(2, '0'),
            })}
            {snapshot.tasting.round?.status === 'REVEALED' && `, ${t('host.revealed')}`}
          </span>
        )}
        {snapshot?.room.status === 'FINISHED' && (
          <span className="font-mono text-sm text-muted">{t('host.finalSubtitle')}</span>
        )}
        {snapshot && !connection.connected && (
          <span role="status" className="font-mono text-sm text-accent">
            {t('host.reconnecting')}
          </span>
        )}
        <span className="flex-1" />
        <LanguageToggle />
      </header>

      {noAccess ? (
        <div className="mt-10 flex flex-col gap-4">
          <p className="text-lg">{t('host.noAccess')}</p>
          <Link to="/">← {t('notFound.home')}</Link>
        </div>
      ) : !snapshot ? (
        <p className="mt-10 text-muted">{t('host.loading')}</p>
      ) : snapshot.room.status === 'LOBBY' ? (
        <HostLobby snapshot={snapshot} token={token} command={connection.command} />
      ) : snapshot.room.status === 'IN_PROGRESS' ? (
        <HostRound snapshot={snapshot} command={connection.command} />
      ) : snapshot.results ? (
        <main className="pt-8">
          <FinalResultsView
            results={snapshot.results}
            criteria={snapshot.criteria}
            participants={snapshot.participants}
          />
        </main>
      ) : null}
    </div>
  );
}
