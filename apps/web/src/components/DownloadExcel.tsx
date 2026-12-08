import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../hooks/useLocale.ts';
import { apiDownload } from '../lib/api.ts';
import { errorMessage } from '../lib/errors.ts';
import { hostToken } from '../lib/rooms.ts';

type Props = { code: string; className?: string };

/**
 * The finished tasting's scores as an .xlsx file (DESIGN.md §3.4). Host only:
 * renders nothing on a device without a host or remote token.
 */
export function DownloadExcel({ code, className = '' }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const token = hostToken(code);
  if (!token) return null;

  async function download() {
    setBusy(true);
    setError(null);
    try {
      await apiDownload(`/rooms/${code}/export.xlsx?lang=${locale}`, {
        token,
        fallbackName: `${code.toLowerCase()}.xlsx`,
      });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void download()}
        className="flex h-11 items-center gap-3 self-start rounded-sm border border-border px-4 font-medium hover:border-text-2 disabled:text-faint"
      >
        {busy ? t('export.downloading') : t('export.download')}
        <span aria-hidden="true" className="font-mono text-sm text-muted">
          .xlsx
        </span>
      </button>
      {error !== null && (
        <p role="alert" className="text-sm text-accent">
          {errorMessage(t, error)}
        </p>
      )}
    </div>
  );
}
