import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HostSnapshot } from '@beer/shared';
import { CancelTasting } from '../../components/CancelTasting.tsx';
import { DownloadExcel } from '../../components/DownloadExcel.tsx';
import { errorMessage } from '../../lib/errors.ts';
import { pad2 } from '../../lib/format.ts';
import type { RoomConnection } from '../../lib/socket.ts';
import { useCommand } from '../../lib/useCommand.ts';

type Props = { snapshot: HostSnapshot; command: RoomConnection['command'] };

/**
 * Host controls on a paired phone (DESIGN.md §3.5, §11.4): the one action
 * that fits the moment, plus a menu for the rarer ones.
 */
export function HostControls({ snapshot, command }: Props) {
  const { t } = useTranslation();
  const runner = useCommand(command);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { room, tasting } = snapshot;
  const round = tasting?.round ?? null;
  const active = snapshot.participants.filter((p) => !p.removed);
  const submitted = new Set(round?.submittedBy ?? []);
  const done = active.filter((p) => submitted.has(p.id)).length;
  const busy = runner.pending !== null;

  let status = '';
  let primary: { label: string; onClick: () => void; disabled?: boolean } | null = null;

  if (room.status === 'LOBBY') {
    status = t('host.joinedCount', { count: active.length });
    primary = {
      label: t('controls.start'),
      disabled: active.length === 0,
      onClick: () => void runner.run('host:start'),
    };
  } else if (room.status === 'IN_PROGRESS' && round) {
    const progress = tasting?.progress;
    status = [
      progress && `${pad2(progress.position)}/${pad2(progress.total)}`,
      round.status === 'OPEN' && t('controls.inCount', { done, total: active.length }),
    ]
      .filter(Boolean)
      .join(' — ');
    if (round.status === 'OPEN') {
      const missing = active.length - done;
      primary = tasting?.allSubmitted
        ? {
            label: t('controls.reveal'),
            onClick: () =>
              void runner.run('host:reveal', { roundIndex: round.index, force: false }),
          }
        : confirmReveal
          ? {
              label: t('controls.revealAnyway', { count: missing }),
              onClick: () => {
                setConfirmReveal(false);
                void runner.run('host:reveal', { roundIndex: round.index, force: true });
              },
            }
          : {
              label: t('controls.revealCount', { done, total: active.length }),
              disabled: round.submittedBy.length === 0,
              onClick: () => setConfirmReveal(true),
            };
    } else if ((tasting?.remainingCount ?? 0) > 0) {
      primary = {
        label: t('controls.next'),
        onClick: () => void runner.run('host:nextBeer', { roundIndex: round.index }),
      };
    } else {
      primary = {
        label: t('controls.final'),
        disabled: !tasting?.canRevealFinal,
        onClick: () => void runner.run('host:revealFinal'),
      };
    }
  } else if (room.status === 'FINISHED') {
    status = t('controls.finished');
  }

  const canReopen = round?.status === 'REVEALED';
  const canEnd =
    room.status === 'IN_PROGRESS' && round?.status !== 'OPEN' && (tasting?.remainingCount ?? 0) > 0;

  return (
    <section
      aria-label={t('controls.label')}
      className="flex flex-col gap-2 rounded-sm border border-border px-3 py-2"
    >
      <div className="flex min-h-11 items-center gap-3">
        <span className="font-mono text-xs font-semibold text-accent uppercase">
          {t('controls.label')}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-text-2">{status}</span>
        {primary && (
          <button
            type="button"
            disabled={busy || primary.disabled}
            onClick={primary.onClick}
            className="h-10 shrink-0 rounded-sm border border-accent px-3 text-sm font-semibold text-accent disabled:border-border disabled:text-faint"
          >
            {primary.label}
          </button>
        )}
        {room.status !== 'FINISHED' && (
          <details className="relative">
            <summary
              aria-label={t('controls.more')}
              className="flex h-10 w-10 cursor-pointer list-none items-center justify-center text-xl text-text-2"
            >
              ⋯
            </summary>
            <div className="absolute right-0 z-10 mt-1 flex w-56 flex-col border border-border bg-bg">
              {canReopen && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runner.run('host:reopen', { roundIndex: round!.index })}
                  className="min-h-11 px-3 text-left hover:bg-surface"
                >
                  {t('host.reopen')}
                </button>
              )}
              {canEnd &&
                (confirmEnd ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmEnd(false);
                      void runner.run('host:endTasting', { roundIndex: round!.index });
                    }}
                    className="min-h-11 px-3 text-left font-semibold text-accent hover:bg-surface"
                  >
                    {t('host.endYes')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEnd(true)}
                    className="min-h-11 px-3 text-left hover:bg-surface"
                  >
                    {t('host.endTasting')}
                  </button>
                ))}
              <CancelTasting
                code={room.code}
                name={room.name}
                className="border-t border-rule px-3"
              />
            </div>
          </details>
        )}
      </div>
      {room.status === 'FINISHED' && <DownloadExcel code={room.code} className="pb-1" />}
      {runner.error && (
        <p role="alert" className="text-sm text-accent">
          {errorMessage(t, runner.error)}
        </p>
      )}
    </section>
  );
}
