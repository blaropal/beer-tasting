import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  CREATOR_PASSCODE_HEADER,
  createRoomResponseSchema,
  creatorInfoSchema,
  type CreateRoomInput,
} from '@beer/shared';
import { Button, FormError, PageTitle } from '../../components/form.tsx';
import { ApiRequestError, apiJson } from '../../lib/api.ts';
import { errorMessage, validationMessage } from '../../lib/errors.ts';
import {
  getCreatorPasscode,
  rememberTasting,
  setCreatorPasscode,
  setCredential,
  setRoomPassword,
} from '../../lib/storage.ts';
import { BeersStep } from './BeersStep.tsx';
import { DetailsStep } from './DetailsStep.tsx';
import {
  emptyDraft,
  loadDraft,
  parseDraft,
  saveDraft,
  STEPS,
  stepIsValid,
  type CreateDraft,
  type Step,
} from './draft.ts';
import { OrderStep } from './OrderStep.tsx';
import { PasscodeStep } from './PasscodeStep.tsx';
import { ScoringStep } from './ScoringStep.tsx';
import { StepNav } from './StepNav.tsx';

/** The create-tasting wizard (DESIGN.md §3.1). */
export function CreatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const creator = useQuery({
    queryKey: ['creator'],
    queryFn: () => apiJson('/creator', creatorInfoSchema),
  });
  const [passcode, setPasscode] = useState(getCreatorPasscode);
  const [passcodeRejected, setPasscodeRejected] = useState(false);
  const [draft, setDraft] = useState<CreateDraft>(
    () => loadDraft() ?? emptyDraft((k) => t(`create.template.${k}`)),
  );
  const [step, setStep] = useState<Step>('details');
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => saveDraft(draft), [draft]);

  const create = useMutation({
    mutationFn: (input: CreateRoomInput) =>
      apiJson('/rooms', createRoomResponseSchema, {
        method: 'POST',
        body: input,
        headers: passcode ? { [CREATOR_PASSCODE_HEADER]: passcode } : {},
      }),
    onSuccess: ({ code, hostToken }, input) => {
      setCredential(code, 'host', hostToken);
      setRoomPassword(code, input.password);
      rememberTasting({ code, name: input.name, status: 'LOBBY', role: 'host' });
      saveDraft(null);
      void navigate(`/room/${code}/host`);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'BAD_CREATOR_PASSCODE') {
        setCreatorPasscode(null);
        setPasscode(null);
        setPasscodeRejected(true);
      }
    },
  });

  if (creator.isPending) return <p className="mt-10 text-muted">{t('host.loading')}</p>;
  if (creator.isError) {
    return (
      <div className="mt-10">
        <FormError>{errorMessage(t, creator.error)}</FormError>
      </div>
    );
  }
  if (creator.data.passcodeRequired && !passcode) {
    return (
      <PasscodeStep
        initialError={passcodeRejected ? t('errors.BAD_CREATOR_PASSCODE') : null}
        onVerified={(value) => {
          setCreatorPasscode(value);
          setPasscode(value);
          setPasscodeRejected(false);
        }}
      />
    );
  }

  const index = STEPS.indexOf(step);
  const isLast = index === STEPS.length - 1;
  const patch = (p: Partial<CreateDraft>) => setDraft((d) => ({ ...d, ...p }));

  function goTo(next: Step) {
    setStep(next);
    setShowErrors(false);
  }

  function advance() {
    if (!stepIsValid(step, draft)) {
      setShowErrors(true);
      return;
    }
    if (!isLast) {
      goTo(STEPS[index + 1] as Step);
      return;
    }
    const input = parseDraft(draft);
    if (input) create.mutate(input);
  }

  const serverIssues =
    create.error instanceof ApiRequestError
      ? create.error.issues
          .map((i) => validationMessage(t, i.message))
          .filter((m): m is string => m !== null)
      : [];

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

      {step === 'details' && <DetailsStep draft={draft} onChange={patch} showErrors={showErrors} />}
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

      {create.isError && (
        <div className="flex flex-col gap-1">
          <FormError>{errorMessage(t, create.error)}</FormError>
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
        <Button
          variant="primary"
          arrow
          className="min-w-56"
          onClick={advance}
          disabled={create.isPending}
        >
          {isLast
            ? create.isPending
              ? t('create.nav.creating')
              : t('create.nav.create')
            : t(`create.steps.${STEPS[index + 1] as Step}`)}
        </Button>
      </div>
    </div>
  );
}
