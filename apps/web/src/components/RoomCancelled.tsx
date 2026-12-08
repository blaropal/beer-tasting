import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { forgetRoom } from '../lib/storage.ts';

/** Shown on every device in a room the host just cancelled (DESIGN.md §3.7). */
export function RoomCancelled({ code }: { code: string }) {
  const { t } = useTranslation();
  useEffect(() => forgetRoom(code), [code]);
  return (
    <div className="mt-10 flex flex-col gap-4">
      <p className="text-lg">{t('cancelTasting.cancelled')}</p>
      <Link to="/">← {t('notFound.home')}</Link>
    </div>
  );
}
