import { Link, Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from './LanguageToggle.tsx';

export function Layout() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 pt-4 pb-8">
      <header className="flex items-center justify-between border-b border-rule pb-3">
        <Link to="/" className="font-medium text-text hover:text-text">
          {t('app.name')}
        </Link>
        <LanguageToggle />
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  );
}
