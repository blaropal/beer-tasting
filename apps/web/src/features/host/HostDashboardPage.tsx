import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { ParticipantView } from '@beer/shared';
import { ChristmasScene } from '../../components/ChristmasScene.tsx';
import { DownloadExcel } from '../../components/DownloadExcel.tsx';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { RoomCancelled } from '../../components/RoomCancelled.tsx';
import { useRoomConnection } from '../../lib/socket.ts';
import { rememberTasting } from '../../lib/storage.ts';
import { useCredentials } from '../../lib/useCredentials.ts';
import { useRoomTheme } from '../../lib/useRoomTheme.ts';
import { FinalResultsView } from '../results/FinalResultsView.tsx';
import { consumeHostFragment } from './hostAccess.ts';
import { HostLobby } from './HostLobby.tsx';
import { HostMenu } from './HostMenu.tsx';
import { HostRound } from './HostRound.tsx';
import { PairingDialog } from './PairingDialog.tsx';

type PairTarget =
  { purpose: 'HOST_REMOTE' } | { purpose: 'RELINK'; participantId: string; name: string };

/**
 * The host dashboard (DESIGN.md §11.3), shown on the shared screen. Kept
 * live over Socket.IO; each room status has its own view. Opens with the
 * host token, or with a paired remote's token.
 */
export function HostDashboardPage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const location = useLocation();
  const navigate = useNavigate();

  // A host link's fragment is consumed before reading credentials.
  const [hadFragment] = useState(() => consumeHostFragment(code, location.hash));
  useEffect(() => {
    if (hadFragment) void navigate(location.pathname, { replace: true });
  }, [hadFragment, location.pathname, navigate]);

  const { credentials, drop } = useCredentials(code);
  const connection = useRoomConnection(code, {
    host: credentials.host,
    remote: credentials.host ? undefined : credentials.remote,
  });
  const snapshot = connection.host;
  useRoomTheme(snapshot?.room.theme);
  const [pairTarget, setPairTarget] = useState<PairTarget | null>(null);
  const closeDialog = useCallback(() => setPairTarget(null), []);
  const relink = useCallback(
    (p: ParticipantView) =>
      setPairTarget({ purpose: 'RELINK', participantId: p.id, name: p.displayName }),
    [],
  );

  useEffect(() => {
    if (snapshot) {
      const { name, status } = snapshot.room;
      rememberTasting({ code, name, status, role: credentials.host ? 'host' : 'remote' });
    }
  }, [snapshot, code, credentials.host]);

  useEffect(() => {
    if (connection.revoked === 'remote') drop('remote');
  }, [connection.revoked, drop]);

  const noAccess =
    (!credentials.host && !credentials.remote) ||
    connection.error !== null ||
    connection.revoked === 'remote';

  return (
    <div className="flex min-h-dvh flex-col px-6 py-6 lg:px-16 lg:py-12">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule pb-5">
        <span className="text-lg font-medium">{snapshot?.room.name ?? t('app.name')}</span>
        {snapshot?.room.status === 'LOBBY' && (
          <span className="font-mono text-sm text-muted">{t('host.waiting')}</span>
        )}
        {snapshot?.room.status === 'IN_PROGRESS' && snapshot.tasting?.progress && (
          <span className="font-mono text-sm text-muted">
            {t('host.beerOf', {
              position: String(snapshot.tasting.progress.position).padStart(2, '0'),
              total: String(snapshot.tasting.progress.total).padStart(2, '0'),
            })}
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
        {snapshot && !connection.cancelled && snapshot.room.status !== 'FINISHED' && (
          <HostMenu
            items={[
              {
                label: t('host.pairRemote'),
                ...(snapshot.remotes.length > 0 && { detail: String(snapshot.remotes.length) }),
                onSelect: () => setPairTarget({ purpose: 'HOST_REMOTE' }),
              },
            ]}
          />
        )}
        <LanguageToggle />
      </header>

      {connection.cancelled ? (
        <RoomCancelled code={code} />
      ) : noAccess ? (
        <div className="mt-10 flex flex-col gap-4">
          <p className="text-lg">{t('host.noAccess')}</p>
          <Link to="/">← {t('notFound.home')}</Link>
        </div>
      ) : !snapshot ? (
        <p className="mt-10 text-muted">{t('host.loading')}</p>
      ) : snapshot.room.status === 'LOBBY' ? (
        <HostLobby
          snapshot={snapshot}
          hostToken={credentials.host ?? null}
          command={connection.command}
          onRelink={relink}
        />
      ) : snapshot.room.status === 'IN_PROGRESS' ? (
        <HostRound snapshot={snapshot} command={connection.command} onRelink={relink} />
      ) : snapshot.results ? (
        <main className="pt-8">
          <FinalResultsView
            results={snapshot.results}
            criteria={snapshot.criteria}
            participants={snapshot.participants}
            showSheets
            actions={<DownloadExcel code={code} />}
          />
        </main>
      ) : null}

      {snapshot && pairTarget && !noAccess && !connection.cancelled && (
        <PairingDialog
          command={connection.command}
          target={pairTarget}
          remotes={snapshot.remotes}
          onClose={closeDialog}
        />
      )}
      {snapshot?.room.theme === 'CHRISTMAS' && <ChristmasScene />}
    </div>
  );
}
