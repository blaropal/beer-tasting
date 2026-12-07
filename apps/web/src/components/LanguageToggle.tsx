import { useTranslation } from 'react-i18next';
import { SUPPORTED_LOCALES } from '@beer/shared';
import { useLocale } from '../hooks/useLocale.ts';
import { setLocale } from '../i18n/index.ts';

export function LanguageToggle() {
  const { t } = useTranslation();
  const current = useLocale();

  return (
    <div role="group" aria-label={t('language.label')} className="flex font-mono text-sm">
      {SUPPORTED_LOCALES.map((locale, i) => (
        <span key={locale} className="flex items-center">
          {i > 0 && (
            <span aria-hidden="true" className="px-1 text-muted">
              /
            </span>
          )}
          <button
            type="button"
            lang={locale}
            aria-pressed={locale === current}
            onClick={() => void setLocale(locale)}
            className={`min-h-11 px-1 ${locale === current ? 'text-text' : 'text-muted hover:text-text-2'}`}
          >
            {t(`language.${locale}`)}
          </button>
        </span>
      ))}
    </div>
  );
}
