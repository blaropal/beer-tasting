import { useTranslation } from 'react-i18next';
import { selectAwards, type Award } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { pad2 } from '../../lib/format.ts';
import { awardText, awardWinner } from './awardText.ts';

type Props = {
  /** Every award that qualified; the pick of up to 6 happens here. */
  awards: Award[];
  /** When the first award starts fading in, after the podium (see reveal.ts). */
  startMs?: number;
};

/**
 * Light-hearted awards below the ranking (DESIGN.md §5.4): hairline rows with
 * the award in mono, the winner in the display font and one line of evidence.
 */
export function Awards({ awards, startMs = 0 }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const picked = selectAwards(awards);
  if (picked.length === 0) return null;

  return (
    <section
      aria-labelledby="awards-heading"
      className="reveal-in"
      style={{ animationDelay: `${startMs}ms` }}
    >
      <h2 id="awards-heading" className="pb-3 font-display text-3xl font-extrabold uppercase">
        {t('awards.title')}
      </h2>
      <ol className="border-b border-rule lg:grid lg:grid-cols-2 lg:gap-x-12">
        {picked.map((award, i) => {
          const { title, evidence } = awardText(t, award, locale);
          return (
            <li
              key={`${award.kind}-${award.style ?? ''}`}
              style={{ animationDelay: `${startMs + i * 140}ms` }}
              className="award-in flex gap-4 border-t border-rule py-3"
            >
              <span className="w-6 pt-1 font-mono text-sm text-faint">{pad2(i + 1)}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-mono text-xs tracking-wide text-accent uppercase">
                  {title}
                </span>
                <span className="font-display text-3xl leading-[1.02] font-extrabold uppercase lg:text-4xl">
                  {awardWinner(t, award)}
                </span>
                {evidence && <span className="text-sm text-muted">{evidence}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
