import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN } from '@beer/shared';
import { TextField } from '../../components/form.tsx';
import type { CreateDraft } from './draft.ts';

type Props = {
  draft: CreateDraft;
  onChange: (patch: Partial<CreateDraft>) => void;
  showErrors: boolean;
};

export function DetailsStep({ draft, onChange, showErrors }: Props) {
  const { t } = useTranslation();
  const nameError = showErrors && !draft.name.trim() ? t('validation.required') : null;
  const passwordError =
    showErrors && draft.password.length < PASSWORD_MIN ? t('validation.passwordTooShort') : null;

  return (
    <div className="flex max-w-lg flex-col gap-6">
      <TextField
        label={t('create.details.name')}
        placeholder={t('create.details.namePlaceholder')}
        value={draft.name}
        onChange={(name) => onChange({ name })}
        error={nameError}
      />
      <TextField
        label={t('create.details.password')}
        hint={t('create.details.passwordHint')}
        value={draft.password}
        onChange={(password) => onChange({ password })}
        error={passwordError}
        autoComplete="new-password"
      />
    </div>
  );
}
