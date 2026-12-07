import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  CREATOR_PASSCODE_HEADER,
  createRoomResponseSchema,
  creatorInfoSchema,
  type CreateRoomInput,
} from '@beer/shared';
import { FormError } from '../../components/form.tsx';
import { ApiRequestError, apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import {
  getCreatorPasscode,
  rememberTasting,
  setCreatorPasscode,
  setCredential,
  setRoomPassword,
} from '../../lib/storage.ts';
import { emptyDraft, loadDraft, parseDraft, saveDraft, type CreateDraft } from './draft.ts';
import { PasscodeStep } from './PasscodeStep.tsx';
import { RoomWizard } from './RoomWizard.tsx';

/** "Create tasting" (DESIGN.md §3.1), behind the creator passcode when one is set. */
export function CreatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const creator = useQuery({
    queryKey: ['creator'],
    queryFn: () => apiJson('/creator', creatorInfoSchema),
  });
  const [passcode, setPasscode] = useState(getCreatorPasscode);
  const [passcodeRejected, setPasscodeRejected] = useState(false);
  const [initialDraft] = useState<CreateDraft>(
    () => loadDraft() ?? emptyDraft((k) => t(`create.template.${k}`)),
  );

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

  return (
    <RoomWizard
      mode="create"
      initialDraft={initialDraft}
      onDraftChange={saveDraft}
      onSubmit={(draft) => {
        const input = parseDraft(draft);
        if (input) create.mutate(input);
      }}
      pending={create.isPending}
      error={create.error}
    />
  );
}
