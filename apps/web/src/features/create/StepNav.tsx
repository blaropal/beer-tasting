import { useTranslation } from 'react-i18next';
import { STEPS, type Step } from './draft.ts';

type Props = { current: Step; onSelect: (step: Step) => void };

/** "01 Details 02 Beers …" — earlier steps are clickable. */
export function StepNav({ current, onSelect }: Props) {
  const { t } = useTranslation();
  const currentIndex = STEPS.indexOf(current);
  return (
    <nav aria-label={t('create.steps.label')} className="border-b border-rule pb-3">
      <ol className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-sm">
        {STEPS.map((step, i) => {
          const label = `${String(i + 1).padStart(2, '0')} ${t(`create.steps.${step}`)}`;
          const isCurrent = step === current;
          return (
            <li key={step}>
              {i < currentIndex ? (
                <button
                  type="button"
                  onClick={() => onSelect(step)}
                  className="min-h-11 text-text-2 hover:text-text"
                >
                  {label}
                </button>
              ) : (
                <span
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`inline-flex min-h-11 items-center border-b-2 ${
                    isCurrent ? 'border-accent text-text' : 'border-transparent text-faint'
                  }`}
                >
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
