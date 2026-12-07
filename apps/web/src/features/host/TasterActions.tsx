import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParticipantView } from '@beer/shared';

type Props = {
  participant: ParticipantView;
  onRelink: () => void;
  onRemove: () => void;
};

/** "Re-link device" and "Remove" for one taster on the dashboard (DESIGN.md §11.3). */
export function TasterActions({ participant, onRelink, onRemove }: Props) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const name = participant.displayName;

  if (confirming) {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span className="text-text-2">{t('host.removeConfirm', { name })}</span>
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
    );
  }
  return (
    <span className="flex items-center gap-4">
      <button
        type="button"
        onClick={onRelink}
        aria-label={t('host.relinkLabel', { name })}
        className="min-h-11 text-sm text-muted hover:text-text"
      >
        {t('host.relink')}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`${t('host.remove')} ${name}`}
        className="min-h-11 text-sm text-muted hover:text-text"
      >
        {t('host.remove')}
      </button>
    </span>
  );
}
