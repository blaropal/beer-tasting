import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormError, PageTitle, TextField } from '../../components/form.tsx';
import { apiVoid } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';

type Props = { onVerified: (passcode: string) => void; initialError?: string | null };

/** Gate shown when the server requires a creator passcode (DESIGN.md §9.1). */
export function PasscodeStep({ onVerified, initialError = null }: Props) {
  const { t } = useTranslation();
  const [passcode, setPasscode] = useState('');
  const verify = useMutation({
    mutationFn: (value: string) =>
      apiVoid('/creator/verify', { method: 'POST', body: { passcode: value } }),
    onSuccess: (_, value) => onVerified(value),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (passcode.trim()) verify.mutate(passcode.trim());
  }

  const error = verify.isError ? errorMessage(t, verify.error) : initialError;

  return (
    <form onSubmit={submit} className="mt-10 flex max-w-sm flex-col gap-6">
      <PageTitle>{t('create.passcode.title')}</PageTitle>
      <p className="text-muted">{t('create.passcode.intro')}</p>
      <TextField
        label={t('create.passcode.label')}
        type="password"
        autoComplete="current-password"
        value={passcode}
        onChange={setPasscode}
      />
      {error && <FormError>{error}</FormError>}
      <Button type="submit" variant="primary" arrow disabled={verify.isPending}>
        {t('create.passcode.submit')}
      </Button>
    </form>
  );
}
