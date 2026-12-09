import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormError, PageTitle } from '../../components/form.tsx';
import { ApiRequestError } from '../../lib/api.ts';
import { errorMessage, validationMessage } from '../../lib/errors.ts';
import { useRoomTheme } from '../../lib/useRoomTheme.ts';
import { BeersStep } from './BeersStep.tsx';
import { DetailsStep } from './DetailsStep.tsx';
import { STEPS, stepIsValid, type CreateDraft, type Step, type WizardMode } from './draft.ts';
import { OrderStep } from './OrderStep.tsx';
import { ScoringStep } from './ScoringStep.tsx';
import { StepNav } from './StepNav.tsx';

type Props = {
  mode: WizardMode;
  initialDraft: CreateDraft;
  onDraftChange?: (draft: CreateDraft) => void;
  /** Called with a draft that passed every step's validation. */
  onSubmit: (draft: CreateDraft) => void;
  pending: boolean;
  error: unknown;
};

/** The four-step room setup, shared by "Create tasting" and "Edit setup" (DESIGN.md §3.1). */
export function RoomWizard({ mode, initialDraft, onDraftChange, onSubmit, pending, error }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<CreateDraft>(initialDraft);
  const [step, setStep] = useState<Step>('details');
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => onDraftChange?.(draft), [draft, onDraftChange]);
  // Preview the room's look while setting it up.
  useRoomTheme(draft.theme);

  const index = STEPS.indexOf(step);
  const isLast = index === STEPS.length - 1;
  const patch = (p: Partial<CreateDraft>) => setDraft((d) => ({ ...d, ...p }));

  function goTo(next: Step) {
    setStep(next);
    setShowErrors(false);
  }

  function advance() {
    if (!stepIsValid(step, draft, mode)) {
      setShowErrors(true);
      return;
    }
    if (isLast) onSubmit(draft);
    else goTo(STEPS[index + 1] as Step);
  }

  const serverIssues =
    error instanceof ApiRequestError
      ? error.issues
          .map((i) => validationMessage(t, i.message))
          .filter((m): m is string => m !== null)
      : [];

  const submitLabel =
    mode === 'edit'
      ? pending
        ? t('edit.saving')
        : t('edit.save')
      : pending
        ? t('create.nav.creating')
        : t('create.nav.create');

  return (
    <div className="mt-6 flex flex-col gap-8">
      <StepNav current={step} onSelect={goTo} />
      <div>
        <PageTitle>{t(`create.steps.${step}`)}</PageTitle>
        {step === 'beers' && <p className="mt-3 text-muted">{t('create.beers.intro')}</p>}
        {step === 'scoring' && (
          <p className="mt-3 max-w-xl text-muted">{t('create.scoring.intro')}</p>
        )}
      </div>

      {step === 'details' && (
        <DetailsStep draft={draft} onChange={patch} showErrors={showErrors} mode={mode} />
      )}
      {step === 'beers' && (
        <BeersStep
          beers={draft.beers}
          onChange={(beers) => patch({ beers })}
          showErrors={showErrors}
        />
      )}
      {step === 'scoring' && (
        <ScoringStep
          criteria={draft.criteria}
          onChange={(criteria) => patch({ criteria })}
          showErrors={showErrors}
        />
      )}
      {step === 'order' && (
        <OrderStep beers={draft.beers} orderMode={draft.orderMode} onChange={patch} />
      )}

      {error !== null && error !== undefined && (
        <div className="flex flex-col gap-1">
          <FormError>{errorMessage(t, error)}</FormError>
          {serverIssues.map((m) => (
            <FormError key={m}>{m}</FormError>
          ))}
        </div>
      )}

      <div className="flex flex-wrap justify-between gap-3 border-t border-rule pt-5">
        {index > 0 ? (
          <Button onClick={() => goTo(STEPS[index - 1] as Step)}>
            ← {t(`create.steps.${STEPS[index - 1] as Step}`)}
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" arrow className="min-w-56" onClick={advance} disabled={pending}>
          {isLast ? submitLabel : t(`create.steps.${STEPS[index + 1] as Step}`)}
        </Button>
      </div>
    </div>
  );
}
