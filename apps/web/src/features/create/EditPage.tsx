import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { hostSnapshotSchema, type UpdateRoomInput } from '@beer/shared';
import { FormError } from '../../components/form.tsx';
import { apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import { getCredentials, setRoomPassword } from '../../lib/storage.ts';
import { parseDraftUpdate, snapshotToDraft } from './draft.ts';
import { RoomWizard } from './RoomWizard.tsx';

/** "Edit setup" from the lobby (DESIGN.md §3.1). Locked once the tasting starts. */
export function EditPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const code = (useParams().code ?? '').toUpperCase();
  const token = getCredentials(code).host;

  const snapshot = useQuery({
    queryKey: ['room', code, 'edit'],
    queryFn: () => apiJson(`/rooms/${code}/snapshot`, hostSnapshotSchema, { token: token ?? '' }),
    enabled: token !== undefined,
    // The draft is seeded once; don't refetch underneath the host's edits.
    staleTime: Infinity,
  });

  const save = useMutation({
    mutationFn: (input: UpdateRoomInput) =>
      apiJson(`/rooms/${code}`, hostSnapshotSchema, {
        method: 'PATCH',
        body: input,
        token: token ?? '',
      }),
    onSuccess: async (_, input) => {
      if (input.password) setRoomPassword(code, input.password);
      await queryClient.invalidateQueries({ queryKey: ['room', code] });
      void navigate(`/room/${code}/host`);
    },
  });

  const back = (
    <Link to={`/room/${code}/host`} className="mt-6 inline-block">
      ← {t('common.back')}
    </Link>
  );

  if (token === undefined) {
    return (
      <div className="mt-10">
        <p>{t('host.noAccess')}</p>
        {back}
      </div>
    );
  }
  if (snapshot.isPending) return <p className="mt-10 text-muted">{t('host.loading')}</p>;
  if (snapshot.isError) {
    return (
      <div className="mt-10">
        <FormError>{errorMessage(t, snapshot.error)}</FormError>
        {back}
      </div>
    );
  }
  if (snapshot.data.room.status !== 'LOBBY') {
    return (
      <div className="mt-10">
        <p>{t('edit.locked')}</p>
        {back}
      </div>
    );
  }

  return (
    <RoomWizard
      mode="edit"
      initialDraft={snapshotToDraft(snapshot.data)}
      onSubmit={(draft) => {
        const input = parseDraftUpdate(draft);
        if (input) save.mutate(input);
      }}
      pending={save.isPending}
      error={save.error}
    />
  );
}
