import { useTranslation } from 'react-i18next';
import type { RankingEntry } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatScore } from '../../lib/format.ts';

type Props = { ranking: Pick<RankingEntry, 'beerId' | 'name' | 'brewery' | 'rank' | 'score'>[] };

/** Visual order of the steps: 2nd, 1st, 3rd. */
const STEP_ORDER = [2, 1, 3] as const;
const STEP_STYLE: Record<number, { height: string; block: string; number: string }> = {
  1: { height: 'h-56 lg:h-72', block: 'bg-accent', number: 'text-on-accent' },
  2: { height: 'h-40 lg:h-52', block: 'bg-rule', number: 'text-text' },
  3: { height: 'h-28 lg:h-36', block: 'bg-surface', number: 'text-text-2' },
};
/** Reveal 3rd → 2nd → 1st (DESIGN.md §3.4). */
const REVEAL_DELAY: Record<number, string> = { 3: '0.3s', 2: '1.3s', 1: '2.3s' };

/**
 * Podium for the top three ranks. Tied beers share a step. With fewer than
 * two ranked beers there is no podium (the ranking says it all).
 */
export function Podium({ ranking }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const ranked = ranking.filter((r) => r.rank !== null);
  if (ranked.length < 2) return null;

  const steps = STEP_ORDER.map((rank) => ({
    rank,
    beers: ranked.filter((r) => r.rank === rank),
  })).filter((step) => step.beers.length > 0);

  return (
    <ol aria-label={t('results.podium')} className="flex items-end justify-center gap-3">
      {steps.map(({ rank, beers }) => {
        const style = STEP_STYLE[rank]!;
        return (
          <li
            key={rank}
            className="podium-rise flex max-w-80 min-w-0 flex-1 flex-col"
            style={{ animationDelay: REVEAL_DELAY[rank] }}
          >
            {beers.map((beer) => (
              <div key={beer.beerId} className="mb-3 flex flex-col">
                <span
                  className={`font-mono text-3xl font-semibold ${rank === 1 ? 'text-accent' : ''}`}
                >
                  {beer.score === null ? '–' : formatScore(beer.score, locale)}
                </span>
                <span className="mt-1 font-display text-3xl leading-[1.02] font-extrabold uppercase lg:text-4xl">
                  {beer.name}
                </span>
                {beer.brewery && <span className="mt-1 text-sm text-muted">{beer.brewery}</span>}
              </div>
            ))}
            <div className={`${style.height} ${style.block} px-4 pt-3`}>
              <span
                className={`font-display text-7xl leading-none font-extrabold ${style.number}`}
                aria-label={t('results.place', { rank })}
              >
                {rank}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
