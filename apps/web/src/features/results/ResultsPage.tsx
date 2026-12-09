import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';
import { resultsSnapshotSchema } from '@beer/shared';
import { Button, FormError, PageTitle, TextField } from '../../components/form.tsx';
import { LanguageToggle } from '../../components/LanguageToggle.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import { formatDate } from '../../lib/format.ts';
import { getCredentials } from '../../lib/storage.ts';
import { useRoomTheme } from '../../lib/useRoomTheme.ts';
import { DownloadExcel } from '../../components/DownloadExcel.tsx';
import { FinalResultsView } from './FinalResultsView.tsx';

type Access = { password: string } | { token: string };

/**
 * Read-only results of a finished tasting (DESIGN.md §3.4): open to anyone
 * with code + password, or straight away for this room's host or tasters.
 */
export function ResultsPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const code = (useParams().code ?? '').toUpperCase();
  const location = useLocation();
  const credentials = getCredentials(code);
  const token = credentials.host ?? credentials.participant;
  const passedPassword = (location.state as { password?: unknown } | null)?.password;
  const [password, setPassword] = useState('');

  const load = useMutation({
    mutationFn: (access: Access) =>
      'token' in access
        ? apiJson(`/rooms/${code}/results`, resultsSnapshotSchema, {
            method: 'POST',
            token: access.token,
          })
        : apiJson(`/rooms/${code}/results`, resultsSnapshotSchema, {
            method: 'POST',
            body: { password: access.password },
          }),
  });
  const { mutate } = load;

  // A token from this device, or the password typed on the join page, opens it directly.
  useEffect(() => {
    if (token) mutate({ token });
    else if (typeof passedPassword === 'string') mutate({ password: passedPassword });
  }, [token, passedPassword, mutate]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (password) mutate({ password });
  }

  const data = load.data;
  useRoomTheme(data?.room.theme);
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-5 lg:px-12 lg:py-10">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule pb-4">
        <span className="text-lg font-medium">{data?.room.name ?? code}</span>
        {data && (
          <span className="font-mono text-sm text-muted">
            {formatDate(data.room.createdAt, locale)}
          </span>
        )}
        <span className="flex-1" />
        <LanguageToggle />
      </header>

      {data ? (
        <main className="pt-8">
          <FinalResultsView
            results={data.results}
            criteria={data.criteria}
            participants={data.participants}
            showSheets
            actions={<DownloadExcel code={code} />}
          />
        </main>
      ) : load.isPending ? (
        <p className="mt-10 text-muted">{t('host.loading')}</p>
      ) : (
        <form onSubmit={submit} className="mt-8 flex max-w-sm flex-col gap-6">
          <div>
            <PageTitle>{t('results.title')}</PageTitle>
            <p className="mt-3 text-muted">{t('results.passwordIntro')}</p>
          </div>
          <TextField
            label={t('join.password')}
            type="password"
            value={password}
            onChange={setPassword}
          />
          {load.isError && <FormError>{errorMessage(t, load.error)}</FormError>}
          <Button type="submit" variant="primary" arrow>
            {t('results.show')}
          </Button>
        </form>
      )}
    </div>
  );
}
