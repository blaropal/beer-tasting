import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CancelTasting } from '../../components/CancelTasting.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatDate } from '../../lib/format.ts';
import { hostToken, refreshMyTastings } from '../../lib/rooms.ts';
import { forgetRoom, listMyTastings, type MyTasting } from '../../lib/storage.ts';

/** Where a remembered room opens. */
function roomPath(tasting: MyTasting): string {
  if (tasting.status === 'FINISHED') return `/room/${tasting.code}/results`;
  if (tasting.roles.includes('host')) return `/room/${tasting.code}/host`;
  if (tasting.roles.includes('taster')) return `/room/${tasting.code}/taste`;
  return `/room/${tasting.code}/remote`;
}

/**
 * This device's tastings (DESIGN.md §3.6). Statuses are refreshed from the
 * server on open, so cancelled and cleaned-up rooms drop off the list.
 */
export function MyTastings() {
  const { t } = useTranslation();
  const [tastings, setTastings] = useState(listMyTastings);
  const [open, setOpen] = useState<string | null>(null);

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

  const reload = () => {
    setOpen(null);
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
                <TastingLink tasting={tasting} />
                <button
                  type="button"
                  aria-label={t('home.actions', { name: tasting.name })}
                  aria-expanded={open === tasting.code}
                  onClick={() => setOpen((o) => (o === tasting.code ? null : tasting.code))}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-xl text-text-2 hover:text-text"
                >
                  ⋯
                </button>
              </div>
              {open === tasting.code && (
                <TastingActions tasting={tasting} onDone={reload} onClose={() => setOpen(null)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TastingLink({ tasting }: { tasting: MyTasting }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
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
  );
}

/** Remove from this device's list, and for an unfinished hosted tasting, cancel it. */
function TastingActions({
  tasting,
  onDone,
  onClose,
}: {
  tasting: MyTasting;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const canCancel = tasting.status !== 'FINISHED' && hostToken(tasting.code) !== undefined;
  const hostsIt = tasting.roles.includes('host') && tasting.status !== 'FINISHED';

  useEffect(() => {
    if (confirmRemove) keepRef.current?.focus();
  }, [confirmRemove]);

  return (
    <div className="flex flex-col gap-3 pb-4">
      {confirmRemove ? (
        <div role="group" aria-label={t('home.remove')} className="flex flex-col gap-2">
          <span className="text-text-2">{t('home.removeConfirm', { name: tasting.name })}</span>
          {hostsIt && <span className="text-sm text-muted">{t('home.removeHostWarning')}</span>}
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                forgetRoom(tasting.code);
                onDone();
              }}
              className="h-11 rounded-sm border border-border px-4 font-medium hover:border-text-2"
            >
              {t('home.removeYes')}
            </button>
            <button
              ref={keepRef}
              type="button"
              onClick={onClose}
              className="min-h-11 text-muted hover:text-text"
            >
              {t('home.keep')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmRemove(true)}
          className="min-h-11 self-start text-sm text-muted underline underline-offset-4 hover:text-text"
        >
          {t('home.remove')}
        </button>
      )}
      {canCancel && !confirmRemove && (
        <CancelTasting code={tasting.code} name={tasting.name} onCancelled={onDone} />
      )}
    </div>
  );
}
