import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pairingCodeResultSchema, type HostSnapshot, type PairingCodeResult } from '@beer/shared';
import { QrCode } from '../../components/QrCode.tsx';
import { errorMessage } from '../../lib/errors.ts';
import type { RoomConnection } from '../../lib/socket.ts';

type Props = {
  command: RoomConnection['command'];
  /** Pair a host remote, or re-link this taster to a new device. */
  target: { purpose: 'HOST_REMOTE' } | { purpose: 'RELINK'; participantId: string; name: string };
  remotes: HostSnapshot['remotes'];
  onClose: () => void;
};

/**
 * Shows a single-use, 2-minute pairing QR — only on an explicit click,
 * because the dashboard is a shared screen (DESIGN.md §3.5, §9.2).
 */
export function PairingDialog({ command, target, remotes, onClose }: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const [pairing, setPairing] = useState<PairingCodeResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [expired, setExpired] = useState(false);
  const remotesAtOpen = useRef(remotes.length);
  const participantId = target.purpose === 'RELINK' ? target.participantId : null;

  const createCode = useCallback(async () => {
    setExpired(false);
    setError(null);
    const ack = await command(
      'host:createPairingCode',
      participantId ? { purpose: 'RELINK', participantId } : { purpose: 'HOST_REMOTE' },
    );
    const parsed = ack.ok ? pairingCodeResultSchema.safeParse(ack.data) : null;
    if (parsed?.success) setPairing(parsed.data);
    else setError(ack.ok ? { code: 'INTERNAL' } : ack.error);
  }, [command, participantId]);

  useEffect(() => {
    // A pairing code is created when the dialog opens; that is the external sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void createCode();
  }, [createCode]);

  // Hide the code once it expires.
  useEffect(() => {
    if (!pairing) return;
    const ms = new Date(pairing.expiresAt).getTime() - Date.now();
    const timer = setTimeout(() => setExpired(true), Math.max(ms, 0));
    return () => clearTimeout(timer);
  }, [pairing]);

  // A newly paired remote means the code was used: close.
  useEffect(() => {
    if (target.purpose === 'HOST_REMOTE' && remotes.length > remotesAtOpen.current) onClose();
  }, [remotes.length, target.purpose, onClose]);

  // Move focus into the dialog, and give it back to whatever opened it on close.
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const link = pairing
    ? `${window.location.origin}/pair#c=${encodeURIComponent(pairing.code)}`
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-10 flex items-center justify-center bg-bg/95 p-6"
    >
      <div className="flex w-full max-w-2xl flex-col gap-6 border border-border bg-bg p-8">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id={titleId} className="font-display text-4xl font-extrabold uppercase">
            {target.purpose === 'HOST_REMOTE'
              ? t('pairing.remoteTitle')
              : t('pairing.relinkTitle', { name: target.name })}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="min-h-11 text-muted hover:text-text"
          >
            {t('pairing.close')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-8">
          {link && !expired ? (
            <QrCode value={link} size={220} label={t('pairing.qrLabel')} />
          ) : (
            <div className="flex h-55 w-55 items-center justify-center border border-border p-4 text-center text-muted">
              {expired ? t('pairing.expired') : t('host.loading')}
            </div>
          )}
          <div className="flex max-w-sm flex-col gap-3">
            <p className="text-lg">
              {target.purpose === 'HOST_REMOTE' ? t('pairing.remoteHelp') : t('pairing.relinkHelp')}
            </p>
            <p className="font-mono text-sm text-muted">{t('pairing.singleUse')}</p>
            {expired && (
              <button
                type="button"
                onClick={() => void createCode()}
                className="h-12 rounded-sm border border-accent px-4 font-semibold text-accent"
              >
                {t('pairing.newCode')}
              </button>
            )}
            {error !== null && (
              <p role="alert" className="text-accent">
                {errorMessage(t, error)}
              </p>
            )}
          </div>
        </div>

        {target.purpose === 'HOST_REMOTE' && remotes.length > 0 && (
          <RemoteList remotes={remotes} command={command} />
        )}
      </div>
    </div>
  );
}

function RemoteList({
  remotes,
  command,
}: {
  remotes: HostSnapshot['remotes'];
  command: RoomConnection['command'];
}) {
  const { t } = useTranslation();
  return (
    <section>
      <h3 className="pb-2 font-mono text-sm font-normal text-muted">{t('pairing.paired')}</h3>
      <ul className="border-b border-rule">
        {remotes.map((r) => (
          <li key={r.id} className="flex min-h-12 items-center gap-4 border-t border-rule">
            <span className={r.online ? '' : 'text-faint'}>{r.label}</span>
            {!r.online && <span className="font-mono text-sm text-faint">{t('host.offline')}</span>}
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => void command('host:revokeRemote', { remoteId: r.id })}
              aria-label={t('pairing.revokeLabel', { label: r.label })}
              className="min-h-11 text-sm text-muted hover:text-text"
            >
              {t('pairing.revoke')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
