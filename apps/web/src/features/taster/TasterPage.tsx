import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';
import type { TasterSnapshot } from '@beer/shared';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { RoomCancelled } from '../../components/RoomCancelled.tsx';
import { useRoomConnection } from '../../lib/socket.ts';
import { rememberTasting } from '../../lib/storage.ts';
import { useCredentials } from '../../lib/useCredentials.ts';
import { useRoomTheme } from '../../lib/useRoomTheme.ts';
import { useWakeLock } from '../../lib/useWakeLock.ts';
import { HostControls } from '../remote/HostControls.tsx';
import { TasterFinal } from './TasterFinal.tsx';
import { TasterRound } from './TasterRound.tsx';

/** The taster's phone (DESIGN.md §11.4). */
export function TasterPage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const { credentials, drop } = useCredentials(code);
  const token = credentials.participant;
  // A host's own phone may also hold a remote token: then the host bar shows on top.
  const connection = useRoomConnection(code, { participant: token, remote: credentials.remote });
  const snapshot = connection.taster;
  // Name of the taster this device was re-linked away from, to explain what happened.
  const [relinkedAway, setRelinkedAway] = useState<string | null>(null);
  useWakeLock(snapshot !== null && snapshot.room.status !== 'FINISHED');
  useRoomTheme(snapshot?.room.theme);

  useEffect(() => {
    if (snapshot) {
      rememberTasting({
        code,
        name: snapshot.room.name,
        status: snapshot.room.status,
        role: 'taster',
      });
    }
  }, [snapshot, code]);

  useEffect(() => {
    if (connection.error === 'UNAUTHORIZED') {
      drop('participant');
      drop('remote');
    }
  }, [connection.error, drop]);

  useEffect(() => {
    if (connection.revoked === 'remote') drop('remote');
    if (connection.revoked === 'participant') {
      // Taster state is about to be dropped; remember who this device used to be.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRelinkedAway((name) => name ?? snapshot?.me.displayName ?? '');
      drop('participant');
    }
  }, [connection.revoked, drop, snapshot]);

  if (!token && !connection.error && relinkedAway === null && !connection.cancelled) {
    return <Navigate to={`/join/${code}`} replace />;
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-3 pb-8">
      <header className="flex min-h-11 items-center justify-between gap-4 font-mono text-sm text-muted">
        <span className="truncate">
          {snapshot?.room.status === 'IN_PROGRESS' && snapshot.progress
            ? t('taster.beerOf', {
                position: String(snapshot.progress.position).padStart(2, '0'),
                total: String(snapshot.progress.total).padStart(2, '0'),
              })
            : snapshot?.room.name}
        </span>
        <span className="flex items-center gap-4">
          {snapshot && <span className="text-text">{snapshot.me.displayName}</span>}
          <LanguageToggle />
        </span>
      </header>
      {snapshot && !connection.connected && (
        <p role="status" className="font-mono text-sm text-accent">
          {t('host.reconnecting')}
        </p>
      )}
      {connection.host && token && !connection.cancelled && (
        <div className="sticky top-0 z-10 bg-bg pb-2">
          <HostControls snapshot={connection.host} command={connection.command} />
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {snapshot?.round
          ? snapshot.round.status === 'REVEALED'
            ? t('taster.announceRevealed', { name: snapshot.round.beer.name })
            : t('taster.announceBeer', { name: snapshot.round.beer.name })
          : ''}
      </p>
      <main className="flex flex-1 flex-col">
        {connection.cancelled ? (
          <RoomCancelled code={code} />
        ) : relinkedAway !== null ? (
          <Message text={t('taster.relinkedAway', { name: relinkedAway })} />
        ) : connection.error ? (
          <Message text={t('taster.lostAccess')}>
            <Link to={`/join/${code}`}>{t('taster.rejoin')} →</Link>
          </Message>
        ) : !snapshot ? (
          <p className="mt-10 text-muted">{t('taster.loading')}</p>
        ) : snapshot.me.removed ? (
          <Message text={t('taster.removed')} />
        ) : snapshot.room.status === 'LOBBY' ? (
          <Waiting snapshot={snapshot} />
        ) : snapshot.room.status === 'IN_PROGRESS' ? (
          <TasterRound snapshot={snapshot} command={connection.command} />
        ) : (
          <TasterFinal snapshot={snapshot} />
        )}
      </main>
    </div>
  );
}

function Message({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="mt-10 flex flex-col gap-4">
      <p className="text-lg">{text}</p>
      {children}
    </div>
  );
}

function Waiting({ snapshot }: { snapshot: TasterSnapshot }) {
  const { t } = useTranslation();
  return (
    <div className="mt-8 flex flex-col">
      <h1 className="font-display text-6xl leading-[0.9] font-extrabold uppercase">
        {t('taster.youreIn')}
      </h1>
      <p className="mt-4 text-lg text-text-2">{t('taster.waiting')}</p>
      <h2 className="mt-10 pb-2 font-mono text-sm font-normal text-muted">
        {t('taster.criteriaIntro')}
      </h2>
      <ul className="border-b border-rule">
        {snapshot.criteria.map((c) => (
          <li key={c.id} className="flex min-h-12 items-center border-t border-rule">
            <span className="flex-1">{c.name}</span>
            <span className="font-mono text-sm text-muted">{c.weight}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
