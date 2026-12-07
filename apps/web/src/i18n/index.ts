import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LOCALE, type Locale } from '@beer/shared';
import { getStoredLocale, setStoredLocale } from '../lib/storage.ts';
import en from './en.json';
import is from './is.json';

export const resources = {
  is: { translation: is },
  en: { translation: en },
} as const;

function applyDocumentLanguage(locale: Locale): void {
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

const initialLocale = getStoredLocale() ?? DEFAULT_LOCALE;

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLocale,
  fallbackLng: DEFAULT_LOCALE,
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});
applyDocumentLanguage(initialLocale);

/** Switches language for this device and remembers the choice (DESIGN.md §11.2). */
export async function setLocale(locale: Locale): Promise<void> {
  await i18n.changeLanguage(locale);
  setStoredLocale(locale);
  applyDocumentLanguage(locale);
}

export default i18n;
