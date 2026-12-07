import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';
import type { TasterSnapshot } from '@beer/shared';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { useRoomConnection } from '../../lib/socket.ts';
import { clearCredential, getCredentials, rememberTasting } from '../../lib/storage.ts';
import { useWakeLock } from '../../lib/useWakeLock.ts';
import { TasterFinal } from './TasterFinal.tsx';
import { TasterRound } from './TasterRound.tsx';

/** The taster's phone (DESIGN.md §11.4). */
export function TasterPage() {
  const { t } = useTranslation();
  const code = (useParams().code ?? '').toUpperCase();
  const token = getCredentials(code).participant;
  const connection = useRoomConnection(code, { participant: token });
  const snapshot = connection.taster;
  useWakeLock(snapshot !== null && snapshot.room.status !== 'FINISHED');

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
    if (connection.error === 'UNAUTHORIZED') clearCredential(code, 'participant');
  }, [connection.error, code]);

  if (!token && !connection.error) return <Navigate to={`/join/${code}`} replace />;

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-3 pb-8">
      <header className="flex min-h-11 items-center justify-between gap-4 font-mono text-sm text-muted">
        <span className="truncate">
          {snapshot?.progress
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
      <main className="flex flex-1 flex-col">
        {connection.error ? (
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
