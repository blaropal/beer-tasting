import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

type Props = { titleKey: 'create.title' | 'join.title' };

/** Stand-in for screens built in later milestones. */
export function PlaceholderPage({ titleKey }: Props) {
  const { t } = useTranslation();
  return (
    <div className="mt-10">
      <h1 className="font-display text-6xl leading-[0.9] font-extrabold uppercase">
        {t(titleKey)}
      </h1>
      <p className="mt-4 text-muted">{t('common.comingSoon')}</p>
      <Link to="/" className="mt-6 inline-block">
        ← {t('common.back')}
      </Link>
    </div>
  );
}
