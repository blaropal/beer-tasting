import { useTranslation } from 'react-i18next';
import type { CriterionView, SheetView } from '@beer/shared';
import { useLocale } from '../hooks/useLocale.ts';
import { formatNumber, formatScore } from '../lib/format.ts';

type Props = {
  criteria: CriterionView[];
  sheets: SheetView[];
  nameOf: (participantId: string) => string;
  /** Active tasters who did not score; shown with dashes. */
  missing?: { id: string; displayName: string }[];
  criterionAverages: Record<string, number | null>;
  score: number | null;
  size?: 'large' | 'normal';
};

/**
 * One beer's score sheet: tasters × criteria + weighted total, closed by an
 * Average row (DESIGN.md §11.6, mockup "Round revealed").
 */
export function ScoreSheetTable({
  criteria,
  sheets,
  nameOf,
  missing = [],
  criterionAverages,
  score,
  size = 'large',
}: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const value = (v: number | null | undefined) =>
    v === null || v === undefined ? '–' : formatNumber(v, locale);
  const row = size === 'large' ? 'h-13' : 'h-10';

  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="text-right align-bottom text-muted">
          <th scope="col" className="pb-2 text-left font-medium">
            {t('host.taster')}
          </th>
          {criteria.map((c) => (
            <th key={c.id} scope="col" className="px-2 pb-2 font-medium">
              {c.name}
              <br />
              <span className="font-mono text-xs text-faint">{c.weight}%</span>
            </th>
          ))}
          <th scope="col" className="pb-2 pl-2 font-semibold text-text">
            {t('host.total')}
          </th>
        </tr>
      </thead>
      <tbody className={`font-mono ${size === 'large' ? 'text-xl' : 'text-base'}`}>
        {sheets.map((s) => (
          <tr key={s.participantId} className={`${row} border-t border-rule text-right`}>
            <th scope="row" className="py-2 text-left font-sans font-medium">
              {nameOf(s.participantId)}
              {s.comment && (
                <span
                  className={`block max-w-[32ch] font-normal text-text-2 italic ${
                    size === 'large' ? 'text-base' : 'text-sm'
                  }`}
                >
                  “{s.comment}”
                </span>
              )}
            </th>
            {criteria.map((c) => (
              <td key={c.id} className="px-2">
                {value(s.scores[c.id])}
              </td>
            ))}
            <td className="pl-2 font-semibold">{formatScore(s.total, locale)}</td>
          </tr>
        ))}
        {missing.map((p) => (
          <tr key={p.id} className={`${row} border-t border-rule text-right text-faint`}>
            <th scope="row" className="text-left font-sans font-medium">
              {p.displayName}
            </th>
            {criteria.map((c) => (
              <td key={c.id} className="px-2">
                –
              </td>
            ))}
            <td className="pl-2">–</td>
          </tr>
        ))}
        <tr className={`${row} border-t-2 border-text text-right`}>
          <th scope="row" className="text-left font-sans font-semibold">
            {t('host.average')}
          </th>
          {criteria.map((c) => (
            <td key={c.id} className="px-2">
              {value(criterionAverages[c.id])}
            </td>
          ))}
          <td className="pl-2 font-semibold text-accent">
            {score === null ? '–' : formatScore(score, locale)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
