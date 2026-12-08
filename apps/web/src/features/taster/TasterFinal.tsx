import { useTranslation } from 'react-i18next';
import type { TasterSnapshot } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatNumber, formatScore, pad2 } from '../../lib/format.ts';
import { Awards } from '../results/Awards.tsx';
import { styleName } from '../results/awardText.ts';

/**
 * Final results on the phone (DESIGN.md §3.4): the group ranking next to
 * this taster's own totals; each beer opens to their scores and note.
 */
export function TasterFinal({ snapshot }: { snapshot: TasterSnapshot }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const final = snapshot.final;
  if (!final) return null;
  const mineFor = (beerId: string) => final.mine.find((m) => m.beerId === beerId);

  const favourite = [...final.mine].sort((a, b) => b.total - a.total)[0];
  const favouriteEntry = favourite && final.ranking.find((r) => r.beerId === favourite.beerId);
  const winnerIds = new Set(final.ranking.filter((r) => r.rank === 1).map((r) => r.beerId));

  return (
    <div className="mt-6 flex flex-col">
      <h1 className="font-display text-5xl leading-[1.02] font-extrabold uppercase">
        {t('results.title')}
      </h1>
      {favouriteEntry && (
        <p className="mt-2 text-muted">
          {winnerIds.has(favouriteEntry.beerId)
            ? t('taster.favouriteWon', { name: favouriteEntry.name })
            : t('taster.favourite', { name: favouriteEntry.name })}
        </p>
      )}

      {final.ranking.length === 0 ? (
        <p className="mt-6">{t('results.none')}</p>
      ) : (
        <div className="mt-6">
          <div aria-hidden="true" className="flex gap-3 pb-2 font-mono text-sm text-muted">
            <span className="w-6" />
            <span className="flex-1">{t('results.beer')}</span>
            <span className="w-12 text-right">{t('taster.group')}</span>
            <span className="w-11 text-right">{t('taster.you')}</span>
          </div>
          <ol>
            {final.ranking.map((entry) => {
              const mine = mineFor(entry.beerId);
              return (
                <li key={entry.beerId} className="border-t border-rule">
                  <details>
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3">
                      <span className="w-6 font-mono text-sm text-faint">
                        {entry.rank === null ? '–' : pad2(entry.rank)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{entry.name}</span>
                        {entry.brewery && (
                          <span className="truncate text-xs text-muted">{entry.brewery}</span>
                        )}
                      </span>
                      <span className="w-12 text-right font-mono">
                        {entry.score === null ? '–' : formatScore(entry.score, locale)}
                      </span>
                      <span className="w-11 text-right font-mono font-semibold text-accent">
                        {mine ? formatScore(mine.total, locale) : '–'}
                      </span>
                    </summary>
                    {mine && (
                      <div className="flex flex-col gap-2 pb-4 pl-9">
                        <ul className="font-mono text-sm text-text-2">
                          {snapshot.criteria.map((c) => (
                            <li key={c.id} className="flex justify-between">
                              <span className="font-sans">{c.name}</span>
                              <span>
                                {mine.scores[c.id] === undefined
                                  ? '–'
                                  : formatNumber(mine.scores[c.id]!, locale)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {mine.note && <p className="text-text-2">{mine.note}</p>}
                      </div>
                    )}
                  </details>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm text-muted">{t('taster.tapForNote')}</p>
        </div>
      )}
      <PersonalStats final={final} />
      <div className="mt-10">
        <Awards awards={final.awards} size="phone" />
      </div>
    </div>
  );
}

/** This taster's own figures (DESIGN.md §5.4); left out when data is thin. */
function PersonalStats({ final }: { final: NonNullable<TasterSnapshot['final']> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { vsOthers, favouriteStyle, tasteTwin } = final.personal;
  const lines = [
    vsOthers !== null &&
      t('awards.vsOthers', {
        value: `${vsOthers > 0 ? '+' : vsOthers < 0 ? '−' : ''}${formatNumber(Math.abs(vsOthers), locale)}`,
      }),
    favouriteStyle && t('awards.favouriteStyle', { style: styleName(t, favouriteStyle) }),
    tasteTwin && t('awards.tasteTwin', { name: tasteTwin.name }),
  ].filter((line): line is string => typeof line === 'string');
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby="stats-heading" className="mt-10">
      <h2 id="stats-heading" className="pb-2 font-mono text-sm font-normal text-muted">
        {t('awards.yourStats')}
      </h2>
      <ul className="border-b border-rule">
        {lines.map((line) => (
          <li key={line} className="flex min-h-12 items-center border-t border-rule">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
