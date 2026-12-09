import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { RoomCancelled } from '../../components/RoomCancelled.tsx';
import { useRoomConnection } from '../../lib/socket.ts';
import { rememberTasting } from '../../lib/storage.ts';
import { useCredentials } from '../../lib/useCredentials.ts';
import { useRoomTheme } from '../../lib/useRoomTheme.ts';
import { HostControls } from './HostControls.tsx';

/** A phone paired only as a host remote, not tasting (DESIGN.md §11.1 `/room/:code/remote`). */
export function RemotePage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const { credentials, drop } = useCredentials(code);
  const connection = useRoomConnection(code, { remote: credentials.remote });
  const snapshot = connection.host;
  useRoomTheme(snapshot?.room.theme);

  useEffect(() => {
    if (connection.revoked === 'remote' || connection.error === 'UNAUTHORIZED') drop('remote');
  }, [connection.revoked, connection.error, drop]);

  useEffect(() => {
    if (snapshot) {
      rememberTasting({
        code,
        name: snapshot.room.name,
        status: snapshot.room.status,
        role: 'remote',
      });
    }
  }, [snapshot, code]);

  if (credentials.participant && credentials.remote) {
    return <Navigate to={`/room/${code}/taste`} replace />;
  }

  const beer = snapshot?.beers.find((b) => b.id === snapshot.tasting?.round?.beerId);

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-6 px-5 pt-3 pb-8">
      <header className="flex min-h-11 items-center justify-between gap-4 font-mono text-sm text-muted">
        <span className="truncate">{snapshot?.room.name ?? t('remote.title')}</span>
        <LanguageToggle />
      </header>
      {connection.cancelled ? (
        <RoomCancelled code={code} />
      ) : !credentials.remote ? (
        <div className="flex flex-col gap-4">
          <p className="text-lg">{t('remote.noAccess')}</p>
          <Link to="/">← {t('notFound.home')}</Link>
        </div>
      ) : !snapshot ? (
        <p className="text-muted">{t('taster.loading')}</p>
      ) : (
        <>
          <h1 className="font-display text-5xl leading-[1.02] font-extrabold uppercase">
            {beer?.name ?? snapshot.room.name}
          </h1>
          <HostControls snapshot={snapshot} command={connection.command} />
        </>
      )}
    </div>
  );
}
