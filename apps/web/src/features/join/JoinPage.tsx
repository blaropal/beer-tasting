import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { joinResponseSchema, roomCodeSchema } from '@beer/shared';
import { Button, FormError, PageTitle, TextField } from '../../components/form.tsx';
import { ApiRequestError, apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import { getCredentials, rememberTasting, setCredential } from '../../lib/storage.ts';

type JoinVars = { code: string; password: string; displayName: string };

/** Join with room code + password + display name (DESIGN.md §3.2). */
export function JoinPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const codeParam = (useParams().code ?? '').toUpperCase();
  const [code, setCode] = useState(codeParam);
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  const join = useMutation({
    mutationFn: ({ code: roomCode, ...body }: JoinVars) =>
      apiJson(`/rooms/${roomCode}/join`, joinResponseSchema, { method: 'POST', body }),
    onSuccess: (res, { code: roomCode }) => {
      setCredential(roomCode, 'participant', res.participantToken);
      rememberTasting({
        code: roomCode,
        name: res.room.name,
        status: res.room.status,
        role: 'taster',
      });
      void navigate(`/room/${roomCode}/taste`);
    },
    onError: (err, { code: roomCode, password: typed }) => {
      // A finished tasting can't be joined, but its results can be viewed.
      if (err instanceof ApiRequestError && err.code === 'ROOM_FINISHED') {
        void navigate(`/room/${roomCode}/results`, { state: { password: typed } });
      }
    },
  });

  // Already in this tasting on this device: go straight back to it.
  if (codeParam && getCredentials(codeParam).participant) {
    return <Navigate to={`/room/${codeParam}/taste`} replace />;
  }

  const normalizedCode = code.trim().toUpperCase();
  const codeValid = roomCodeSchema.safeParse(normalizedCode).success;
  const errors = {
    code: !codeValid ? t('validation.required') : null,
    password: !password ? t('validation.required') : null,
    name: !displayName.trim() ? t('validation.required') : null,
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (errors.code || errors.password || errors.name) {
      setShowErrors(true);
      return;
    }
    join.mutate({ code: normalizedCode, password, displayName: displayName.trim() });
  }

  const nameTaken = join.error instanceof ApiRequestError && join.error.code === 'NAME_TAKEN';

  return (
    <form onSubmit={submit} noValidate className="mt-8 flex max-w-sm flex-col gap-6">
      <div>
        <PageTitle>{t('join.title')}</PageTitle>
        <p className="mt-3 text-muted">{t('join.intro')}</p>
      </div>
      <TextField
        label={t('join.code')}
        value={code}
        onChange={(v) => setCode(v.toUpperCase())}
        error={showErrors ? errors.code : null}
        inputClassName="font-mono text-2xl tracking-[0.1em] uppercase"
        autoComplete="off"
      />
      <TextField
        label={t('join.password')}
        type="password"
        value={password}
        onChange={setPassword}
        error={showErrors ? errors.password : null}
        autoComplete="off"
      />
      <TextField
        label={t('join.name')}
        hint={t('join.nameHint')}
        value={displayName}
        onChange={setDisplayName}
        error={nameTaken ? t('errors.NAME_TAKEN') : showErrors ? errors.name : null}
        autoComplete="nickname"
      />
      {join.isError && !nameTaken && <FormError>{errorMessage(t, join.error)}</FormError>}
      <Button type="submit" variant="primary" arrow disabled={join.isPending}>
        {join.isPending ? t('join.joining') : t('join.submit')}
      </Button>
    </form>
  );
}
