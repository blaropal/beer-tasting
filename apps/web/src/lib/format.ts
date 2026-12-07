import type { Locale } from '@beer/shared';

/** Scores always show 2 decimals in the viewer's locale: "7,78" (is) / "7.78" (en). */
export function formatScore(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

/** A number with a fixed number of decimals in the viewer's locale ("7,5" / "7.5"). */
export function formatNumber(value: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** "03" — positions and indexes on the tap-list style screens. */
export const pad2 = (n: number) => String(n).padStart(2, '0');
