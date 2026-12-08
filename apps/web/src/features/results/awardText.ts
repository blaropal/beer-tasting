import type { TFunction } from 'i18next';
import { STYLE_FAMILIES, type Award, type Locale, type StyleFamily } from '@beer/shared';
import { formatNumber } from '../../lib/format.ts';

const isFamily = (style: string): style is StyleFamily =>
  (STYLE_FAMILIES as readonly string[]).includes(style);

/** A style family's name in the UI language; raw labels pass through. */
export function styleName(t: TFunction, style: string | null): string {
  if (!style) return '';
  return isFamily(style) ? t(`awards.styles.${style}`) : style;
}

/** Who or what an award goes to: "Anna", "Anna & Siggi", a beer or a style. */
export function awardWinner(t: TFunction, award: Award): string {
  if (award.kind === 'GROUP_FAVOURITE_STYLE') return styleName(t, award.style);
  if (award.beer && award.tasters.length === 0) return award.beer.name;
  const [a, b] = award.tasters.map((x) => x.name);
  return b === undefined ? (a ?? '') : t('awards.and', { a, b });
}

/** The award's name and its one-line evidence (DESIGN.md §5.4). */
export function awardText(t: TFunction, award: Award, locale: Locale) {
  const style = styleName(t, award.style);
  const title = t(`awards.kind.${award.kind}`, { style });
  const beer = award.beer?.name ?? '';
  const n = (x: number, digits = 1) => formatNumber(x, locale, digits);
  const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${n(Math.abs(x))}`;
  const value =
    award.kind === 'MOST_GENEROUS' || award.kind === 'STYLE_FAN'
      ? signed(award.value)
      : award.kind === 'TOUGHEST_CRITIC'
        ? n(Math.abs(award.value))
        : award.kind === 'QUICK_DRAW'
          ? n(award.value, 0)
          : n(award.value);
  return {
    title,
    evidence: t(`awards.evidence.${award.kind}`, {
      value,
      beer,
      detail: award.detail === null ? '' : n(award.detail),
    }),
  };
}
