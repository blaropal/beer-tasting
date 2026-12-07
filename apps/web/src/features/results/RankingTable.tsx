import { useTranslation } from 'react-i18next';
import type { CriterionView, RankingEntry } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatNumber, formatScore, pad2 } from '../../lib/format.ts';

type Props = { ranking: RankingEntry[]; criteria: CriterionView[] };

/** Full ranking: rank, beer, per-criterion averages, score, number of scores (DESIGN.md §3.4). */
export function RankingTable({ ranking, criteria }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-right align-bottom text-muted">
            <th scope="col" className="w-10 pb-2 text-left font-mono text-sm font-normal">
              #
            </th>
            <th scope="col" className="pb-2 text-left font-medium">
              {t('results.beer')}
            </th>
            {criteria.map((c) => (
              <th key={c.id} scope="col" className="hidden px-2 pb-2 font-medium md:table-cell">
                {c.name}
              </th>
            ))}
            <th scope="col" className="pb-2 pl-2 font-semibold text-text">
              {t('results.score')}
            </th>
            <th scope="col" className="w-12 pb-2 pl-2 font-mono text-sm font-normal">
              n
            </th>
          </tr>
        </thead>
        <tbody>
          {ranking.map((r) => (
            <tr key={r.beerId} className="h-14 border-t border-rule text-right">
              <td className="text-left font-mono text-sm text-faint">
                {r.rank === null ? '–' : pad2(r.rank)}
              </td>
              <th scope="row" className="text-left font-normal">
                <span className="block text-lg font-medium">{r.name}</span>
                {r.brewery && <span className="block text-sm text-muted">{r.brewery}</span>}
              </th>
              {criteria.map((c) => {
                const avg = r.criterionAverages[c.id];
                return (
                  <td key={c.id} className="hidden px-2 font-mono md:table-cell">
                    {avg === null || avg === undefined ? '–' : formatNumber(avg, locale)}
                  </td>
                );
              })}
              <td
                className={`pl-2 font-mono text-xl font-semibold ${r.rank === 1 ? 'text-accent' : ''}`}
              >
                {r.score === null ? '–' : formatScore(r.score, locale)}
              </td>
              <td className="pl-2 font-mono text-sm text-muted">{r.sheetCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
