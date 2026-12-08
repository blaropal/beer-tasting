import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CriterionView, FinalResults } from '@beer/shared';
import { ScoreSheetTable } from '../../components/ScoreSheetTable.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatScore } from '../../lib/format.ts';
import { Awards } from './Awards.tsx';
import { Podium } from './Podium.tsx';
import { revealTimes } from './reveal.ts';
import { RankingTable } from './RankingTable.tsx';

type Props = {
  results: FinalResults;
  criteria: CriterionView[];
  participants: { id: string; displayName: string }[];
  /** Per-beer score sheets, folded away under each beer (dashboard and results page). */
  showSheets?: boolean;
  /** Extra controls beside the title, e.g. the host's Excel download. */
  actions?: ReactNode;
};

/** Podium, full ranking and optionally every score sheet (DESIGN.md §3.4). */
export function FinalResultsView({
  results,
  criteria,
  participants,
  showSheets = false,
  actions,
}: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const nameOf = (id: string) => participants.find((p) => p.id === id)?.displayName ?? '—';
  // The ranking would give the winner away, so it waits for the podium.
  const { rankingMs, awardsMs } = revealTimes(results.ranking);

  if (results.ranking.length === 0) {
    return (
      <div className="mt-10 flex flex-col gap-6">
        <p className="text-lg">{t('results.none')}</p>
        {actions}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-5xl leading-none font-extrabold uppercase lg:text-6xl">
          {t('results.title')}
        </h1>
        {actions}
      </div>
      <Podium ranking={results.ranking} />
      <section
        aria-labelledby="ranking-heading"
        className="reveal-in"
        style={{ animationDelay: `${rankingMs}ms` }}
      >
        <h2 id="ranking-heading" className="pb-3 font-display text-3xl font-extrabold uppercase">
          {t('results.fullRanking')}
        </h2>
        <RankingTable ranking={results.ranking} criteria={criteria} />
      </section>
      <Awards awards={results.awards} startMs={awardsMs} />

      {showSheets && (
        <section
          aria-labelledby="sheets-heading"
          className="reveal-in flex flex-col"
          style={{ animationDelay: `${awardsMs}ms` }}
        >
          <h2 id="sheets-heading" className="pb-3 font-display text-3xl font-extrabold uppercase">
            {t('results.sheets')}
          </h2>
          {results.ranking.map((entry) => {
            const sheets = results.sheets.find((s) => s.beerId === entry.beerId)?.sheets ?? [];
            return (
              <details key={entry.beerId} className="group border-t border-rule">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 font-medium hover:text-accent [&::-webkit-details-marker]:hidden">
                  <span
                    aria-hidden="true"
                    className="w-5 font-mono text-xl leading-none text-accent"
                  >
                    <span className="group-open:hidden">+</span>
                    <span className="hidden group-open:inline">−</span>
                  </span>
                  <span className="flex-1">{entry.name}</span>
                  <span className="font-mono text-text-2">
                    {entry.score === null ? '–' : formatScore(entry.score, locale)}
                  </span>
                </summary>
                <div className="overflow-x-auto pb-5">
                  <ScoreSheetTable
                    size="normal"
                    criteria={criteria}
                    sheets={sheets}
                    nameOf={nameOf}
                    criterionAverages={entry.criterionAverages}
                    score={entry.score}
                  />
                </div>
              </details>
            );
          })}
        </section>
      )}
    </div>
  );
}
