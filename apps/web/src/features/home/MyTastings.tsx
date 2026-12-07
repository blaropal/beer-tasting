import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatDate } from '../../lib/format.ts';
import { listMyTastings, type MyTasting } from '../../lib/storage.ts';

/** Where a remembered room opens. Room routes arrive in later milestones. */
function roomPath(tasting: MyTasting): string {
  if (tasting.status === 'FINISHED') return `/room/${tasting.code}/results`;
  if (tasting.roles.includes('host')) return `/room/${tasting.code}/host`;
  if (tasting.roles.includes('taster')) return `/room/${tasting.code}/taste`;
  return `/room/${tasting.code}/remote`;
}

export function MyTastings() {
  const { t } = useTranslation();
  const locale = useLocale();
  const [tastings] = useState(listMyTastings);

  return (
    <section className="mt-auto pt-12">
      <h2 className="mb-2 font-mono text-sm font-normal text-muted">{t('home.myTastings')}</h2>
      {tastings.length === 0 ? (
        <p className="border-t border-rule pt-3 text-faint">{t('home.noTastings')}</p>
      ) : (
        <ul className="border-b border-rule">
          {tastings.map((tasting) => (
            <li key={tasting.code} className="border-t border-rule">
              <Link
                to={roomPath(tasting)}
                className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-text hover:text-text"
              >
                <span className="font-medium">{tasting.name}</span>
                <span className="ml-auto font-mono text-sm text-muted">
                  {formatDate(tasting.updatedAt, locale)} —{' '}
                  {tasting.roles.map((r) => t(`home.role.${r}`)).join(', ')} —{' '}
                  {t(`home.status.${tasting.status}`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
