import { useTranslation } from 'react-i18next';
import { selectAwards, type Award } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { pad2 } from '../../lib/format.ts';
import { awardText, awardWinner } from './awardText.ts';

type Props = {
  /** Every award that qualified; the pick of up to 6 happens here. */
  awards: Award[];
  size?: 'screen' | 'phone';
};

/**
 * Light-hearted awards below the ranking (DESIGN.md §5.4): hairline rows with
 * the award in mono, the winner in the display font and one line of evidence.
 */
export function Awards({ awards, size = 'screen' }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const picked = selectAwards(awards);
  if (picked.length === 0) return null;
  const screen = size === 'screen';

  return (
    <section aria-labelledby="awards-heading">
      <h2
        id="awards-heading"
        className={`pb-3 font-display font-extrabold uppercase ${screen ? 'text-3xl' : 'text-2xl'}`}
      >
        {t('awards.title')}
      </h2>
      <ol className={`border-b border-rule ${screen ? 'lg:grid lg:grid-cols-2 lg:gap-x-12' : ''}`}>
        {picked.map((award, i) => {
          const { title, evidence } = awardText(t, award, locale);
          return (
            <li
              key={`${award.kind}-${award.style ?? ''}`}
              style={{ animationDelay: `${(screen ? 3200 : 0) + i * 140}ms` }}
              className="award-in flex gap-4 border-t border-rule py-3"
            >
              <span className="w-6 pt-1 font-mono text-sm text-faint">{pad2(i + 1)}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-mono text-xs tracking-wide text-accent uppercase">
                  {title}
                </span>
                <span
                  className={`font-display leading-[1.02] font-extrabold uppercase ${
                    screen ? 'text-3xl lg:text-4xl' : 'text-2xl'
                  }`}
                >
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
