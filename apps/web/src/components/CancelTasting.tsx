import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { errorMessage } from '../lib/errors.ts';
import { cancelRoom } from '../lib/rooms.ts';

type Props = {
  code: string;
  name: string;
  /** Runs after the room is deleted; by default the app goes home. */
  onCancelled?: () => void;
  className?: string;
};

/**
 * "Cancel tasting" with an inline confirmation (DESIGN.md §3.7). Deletes the
 * room for everyone; the safe choice gets focus.
 */
export function CancelTasting({ code, name, onCancelled, className = '' }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await cancelRoom(code);
      if (onCancelled) onCancelled();
      else void navigate('/');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {confirming ? (
        <div
          role="group"
          aria-label={t('cancelTasting.action')}
          className="flex flex-wrap items-center gap-x-4 gap-y-2"
        >
          <span className="text-text-2">{t('cancelTasting.confirm', { name })}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm()}
            className="h-11 rounded-sm bg-accent px-4 font-semibold text-on-accent disabled:bg-surface disabled:text-muted"
          >
            {t('cancelTasting.yes')}
          </button>
          <button
            ref={keepRef}
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-11 text-muted hover:text-text"
          >
            {t('cancelTasting.keep')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="min-h-11 self-start text-sm text-muted underline underline-offset-4 hover:text-text"
        >
          {t('cancelTasting.action')}
        </button>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-accent">
          {errorMessage(t, error)}
        </p>
      )}
    </div>
  );
}
