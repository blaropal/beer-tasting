import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { HostSnapshot, ParticipantView } from '@beer/shared';
import { QrCode } from '../../components/QrCode.tsx';
import type { RoomConnection } from '../../lib/socket.ts';
import { getRoomPassword } from '../../lib/storage.ts';
import { errorMessage } from '../../lib/errors.ts';
import { useCommand } from '../../lib/useCommand.ts';
import { buildHostLink } from './hostAccess.ts';

type Props = {
  snapshot: HostSnapshot;
  token: string;
  command: RoomConnection['command'];
};

/** Lobby on the shared screen (DESIGN.md §11.3, mockup "Dashboard · Lobby"). */
export function HostLobby({ snapshot, token, command }: Props) {
  const { t } = useTranslation();
  const { code } = snapshot.room;
  const password = getRoomPassword(code);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const joinUrl = `${window.location.origin}/join/${code}`;
  const tasters = snapshot.participants.filter((p) => !p.removed);
  const runner = useCommand(command);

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

        <div className="mt-auto flex flex-wrap items-end gap-7">
          <QrCode value={joinUrl} size={160} label={t('host.qrLabel')} />
          <div className="flex flex-col gap-2">
            <span className="text-xl font-medium">{t('host.scanToJoin')}</span>
            <span className="font-mono text-lg break-all text-accent">{joinUrl}</span>
            <span className="max-w-md text-muted">{t('host.tastingToo')}</span>
          </div>
        </div>
        <div className="flex flex-col items-start gap-1">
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
          <span className="font-mono text-muted">
            {t('host.joinedCount', { count: tasters.length })}
          </span>
        </div>
        {tasters.length === 0 ? (
          <p className="border-t border-rule pt-3 text-muted">{t('host.noTasters')}</p>
        ) : (
          <ol className="border-b border-rule">
            {tasters.map((p, i) => (
              <TasterRow
                key={p.id}
                participant={p}
                index={i}
                onRemove={() => void runner.run('host:removeParticipant', { participantId: p.id })}
              />
            ))}
          </ol>
        )}

        <div className="flex-1" />
        <div className="flex flex-wrap items-baseline justify-between gap-2 pt-6 pb-4">
          <span className="font-mono text-sm text-muted">{summary}</span>
          <Link to={`/room/${code}/edit`} className="min-h-11 content-center">
            {t('host.editSetup')}
          </Link>
        </div>
        <button
          type="button"
          disabled={tasters.length === 0 || runner.pending !== null}
          onClick={() => void runner.run('host:start')}
          className="flex h-18 items-center justify-between rounded-sm bg-accent px-6 text-xl font-semibold text-on-accent hover:bg-accent-hover disabled:bg-surface disabled:text-muted"
        >
          {t('host.start')}
          <span aria-hidden="true">→</span>
        </button>
        {runner.error && (
          <p role="alert" className="pt-2 text-accent">
            {errorMessage(t, runner.error)}
          </p>
        )}
      </section>
    </main>
  );
}

function TasterRow({
  participant,
  index,
  onRemove,
}: {
  participant: ParticipantView;
  index: number;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const offline = !participant.online;

  return (
    <li
      className={`flex min-h-13 flex-wrap items-center gap-x-5 border-t border-rule ${
        offline ? 'text-faint' : ''
      }`}
    >
      <span className="w-6 font-mono text-sm text-faint">{String(index + 1).padStart(2, '0')}</span>
      <span className="text-xl font-medium">{participant.displayName}</span>
      {offline && <span className="font-mono text-sm">{t('host.offline')}</span>}
      <span className="flex-1" />
      {confirming ? (
        <span className="flex items-center gap-3">
          <span className="text-text-2">
            {t('host.removeConfirm', { name: participant.displayName })}
          </span>
          <button type="button" onClick={onRemove} className="min-h-11 font-medium text-accent">
            {t('host.removeYes')}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-11 text-muted hover:text-text"
          >
            {t('host.cancel')}
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`${t('host.remove')} ${participant.displayName}`}
          className="min-h-11 text-sm text-muted hover:text-text"
        >
          {t('host.remove')}
        </button>
      )}
    </li>
  );
}
