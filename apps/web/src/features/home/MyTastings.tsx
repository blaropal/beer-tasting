import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocale } from '../../hooks/useLocale.ts';
import { errorMessage } from '../../lib/errors.ts';
import { formatDate } from '../../lib/format.ts';
import { cancelRoom, hostToken, refreshMyTastings } from '../../lib/rooms.ts';
import { forgetRoom, listMyTastings, type MyTasting } from '../../lib/storage.ts';

/** Where a remembered room opens. */
function roomPath(tasting: MyTasting): string {
  if (tasting.status === 'FINISHED') return `/room/${tasting.code}/results`;
  if (tasting.roles.includes('host')) return `/room/${tasting.code}/host`;
  if (tasting.roles.includes('taster')) return `/room/${tasting.code}/taste`;
  return `/room/${tasting.code}/remote`;
}

/** An unfinished tasting this device can cancel; others are only forgotten. */
const cancellable = (tasting: MyTasting) =>
  tasting.status !== 'FINISHED' && hostToken(tasting.code) !== undefined;

/**
 * This device's tastings (DESIGN.md §3.6). Statuses are refreshed from the
 * server on open, so cancelled and cleaned-up rooms drop off the list. Each
 * row's × removes it after one confirmation: an unfinished hosted tasting is
 * cancelled for everyone (§3.7), any other is only forgotten on this device.
 */
export function MyTastings() {
  const { t } = useTranslation();
  const locale = useLocale();
  const [tastings, setTastings] = useState(listMyTastings);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    refreshMyTastings()
      .then((fresh) => {
        if (active) setTastings(fresh);
      })
      .catch(() => {
        // Offline or server trouble: keep showing what this device remembers.
      });
    return () => {
      active = false;
    };
  }, []);

  const removed = () => {
    setConfirming(null);
    setTastings(listMyTastings());
  };

  return (
    <section className="mt-auto pt-12">
      <h2 className="mb-2 font-mono text-sm font-normal text-muted">{t('home.myTastings')}</h2>
      {tastings.length === 0 ? (
        <p className="border-t border-rule pt-3 text-faint">{t('home.noTastings')}</p>
      ) : (
        <ul className="border-b border-rule">
          {tastings.map((tasting) => (
            <li key={tasting.code} className="border-t border-rule">
              <div className="flex items-center gap-2">
                <Link
                  to={roomPath(tasting)}
                  className="flex min-h-14 flex-1 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-text hover:text-text"
                >
                  <span className="font-medium">{tasting.name}</span>
                  <span className="ml-auto font-mono text-sm text-muted">
                    {formatDate(tasting.updatedAt, locale)} —{' '}
                    {tasting.roles.map((r) => t(`home.role.${r}`)).join(', ')} —{' '}
                    {t(`home.status.${tasting.status}`)}
                  </span>
                </Link>
                <button
                  type="button"
                  aria-label={
                    cancellable(tasting)
                      ? t('home.cancelLabel', { name: tasting.name })
                      : t('home.removeLabel', { name: tasting.name })
                  }
                  onClick={() => setConfirming(tasting.code)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-xl text-muted hover:text-text"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              {confirming === tasting.code && (
                <ConfirmRemove
                  tasting={tasting}
                  onDone={removed}
                  onKeep={() => setConfirming(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ConfirmRemove({
  tasting,
  onDone,
  onKeep,
}: {
  tasting: MyTasting;
  onDone: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation();
  const keepRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const cancel = cancellable(tasting);

  useEffect(() => keepRef.current?.focus(), []);

  async function confirm() {
    if (!cancel) {
      forgetRoom(tasting.code);
      onDone();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await cancelRoom(tasting.code);
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div
      role="group"
      aria-label={
        cancel ? t('cancelTasting.action') : t('home.removeLabel', { name: tasting.name })
      }
      className="flex flex-col gap-3 pb-4"
    >
      <span className="text-text-2">
        {cancel
          ? t('cancelTasting.confirm', { name: tasting.name })
          : t('home.removeConfirm', { name: tasting.name })}
      </span>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void confirm()}
          className="h-11 rounded-sm bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover disabled:bg-surface disabled:text-muted"
        >
          {cancel ? t('cancelTasting.yes') : t('home.removeYes')}
        </button>
        <button
          ref={keepRef}
          type="button"
          onClick={onKeep}
          className="min-h-11 px-1 text-muted hover:text-text"
        >
          {cancel ? t('cancelTasting.keep') : t('home.keep')}
        </button>
      </div>
      {error !== null && (
        <p role="alert" className="text-sm text-accent">
          {errorMessage(t, error)}
        </p>
      )}
    </div>
  );
}
