import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="mt-10">
      <h1 className="font-display text-6xl leading-[0.9] font-extrabold uppercase">
        {t('notFound.title')}
      </h1>
      <Link to="/" className="mt-6 inline-block">
        ← {t('notFound.home')}
      </Link>
    </div>
  );
}
