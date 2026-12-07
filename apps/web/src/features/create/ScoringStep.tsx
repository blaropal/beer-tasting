import { useTranslation } from 'react-i18next';
import { MAX_CRITERIA, WEIGHT_TOTAL } from '@beer/shared';
import { Button, FormError } from '../../components/form.tsx';
import { validationMessage } from '../../lib/errors.ts';
import {
  criteriaIssues,
  newKey,
  templateCriteria,
  weightTotal,
  withEvenWeights,
  type DraftCriterion,
} from './draft.ts';

type Props = {
  criteria: DraftCriterion[];
  onChange: (criteria: DraftCriterion[]) => void;
  showErrors: boolean;
};

const cellInput =
  'h-11 rounded-none border-0 bg-transparent px-0 text-text focus:border-b-2 focus:border-accent focus-visible:outline-none';

export function ScoringStep({ criteria, onChange, showErrors }: Props) {
  const { t } = useTranslation();
  const total = weightTotal(criteria);
  const diff = WEIGHT_TOTAL - total;

  const update = (key: string, patch: Partial<DraftCriterion>) =>
    onChange(criteria.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const messages = showErrors
    ? [
        ...(criteria.some((c) => !c.name.trim()) ? [t('validation.required')] : []),
        ...criteriaIssues(criteria)
          .map((m) => validationMessage(t, m))
          .filter((m): m is string => m !== null),
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => onChange(templateCriteria((k) => t(`create.template.${k}`)))}>
          {t('create.scoring.useTemplate')}
        </Button>
        <Button
          onClick={() => onChange(withEvenWeights(criteria))}
          disabled={criteria.length === 0}
        >
          {t('create.scoring.distribute')}
        </Button>
      </div>

      <div>
        <div aria-hidden="true" className="flex gap-4 pb-2 font-mono text-sm text-muted">
          <span className="w-7" />
          <span className="flex-1">{t('create.scoring.criterion')}</span>
          <span className="w-24 text-right">{t('create.scoring.weight')}</span>
          <span className="w-11" />
        </div>
        <ol>
          {criteria.map((c, i) => {
            const n = i + 1;
            return (
              <li key={c.key} className="flex min-h-15 items-center gap-4 border-t border-rule">
                <span className="w-7 font-mono text-sm text-faint">
                  {String(n).padStart(2, '0')}
                </span>
                <input
                  aria-label={t('create.scoring.nameLabel', { n })}
                  value={c.name}
                  onChange={(e) => update(c.key, { name: e.target.value })}
                  className={`${cellInput} min-w-0 flex-1 text-lg font-medium`}
                />
                <span className="flex w-24 items-center justify-end gap-1">
                  <input
                    aria-label={t('create.scoring.weightLabel', { n })}
                    inputMode="numeric"
                    value={c.weight}
                    onChange={(e) => update(c.key, { weight: e.target.value })}
                    className={`${cellInput} w-14 border-b border-border text-right font-mono text-lg font-semibold`}
                  />
                  <span className="font-mono text-muted">%</span>
                </span>
                <button
                  type="button"
                  aria-label={t('create.scoring.removeLabel', { n })}
                  onClick={() => onChange(criteria.filter((x) => x.key !== c.key))}
                  className="h-11 w-11 text-xl text-muted hover:text-text"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          disabled={criteria.length >= MAX_CRITERIA}
          onClick={() => onChange([...criteria, { key: newKey(), name: '', weight: '' }])}
          className="h-13 w-full border-t border-rule text-left font-medium text-accent hover:text-accent-hover disabled:text-faint"
        >
          {t('create.scoring.add')}
        </button>
      </div>

      <div
        aria-live="polite"
        className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t-2 border-text py-4"
      >
        <span className="font-mono text-2xl font-semibold">
          {total}
          <span className="text-muted"> / {WEIGHT_TOTAL}%</span>
        </span>
        <span className={diff === 0 ? 'text-text-2' : 'text-accent'}>
          {diff === 0
            ? t('create.scoring.ok')
            : diff > 0
              ? t('create.scoring.left', { count: diff })
              : t('create.scoring.over', { count: -diff })}
        </span>
      </div>

      {messages.map((m) => (
        <FormError key={m}>{m}</FormError>
      ))}
    </div>
  );
}
