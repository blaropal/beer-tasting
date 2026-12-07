import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { pairResponseSchema } from '@beer/shared';
import { FormError, PageTitle } from '../../components/form.tsx';
import { apiJson } from '../../lib/api.ts';
import { errorMessage } from '../../lib/errors.ts';
import { getCredentials, rememberTasting, setCredential } from '../../lib/storage.ts';

/**
 * `/pair#c=<code>`: where a pairing QR lands (DESIGN.md §3.5). The code is
 * in the fragment so it never reaches server logs; it is posted once.
 */
export function PairPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [code] = useState(() => new URLSearchParams(location.hash.slice(1)).get('c'));
  const started = useRef(false);

  const pair = useMutation({
    mutationFn: (pairingCode: string) =>
      apiJson('/pair', pairResponseSchema, { method: 'POST', body: { code: pairingCode } }),
    onSuccess: (res) => {
      if (res.kind === 'HOST_REMOTE') {
        setCredential(res.roomCode, 'remote', res.remoteToken);
        rememberTasting({ code: res.roomCode, ...res.room, role: 'remote' });
        // On the host's own tasting phone the controls sit on top of the score sheet.
        const tasting = getCredentials(res.roomCode).participant !== undefined;
        void navigate(`/room/${res.roomCode}/${tasting ? 'taste' : 'remote'}`, { replace: true });
      } else {
        setCredential(res.roomCode, 'participant', res.participantToken);
        rememberTasting({ code: res.roomCode, ...res.room, role: 'taster' });
        void navigate(`/room/${res.roomCode}/taste`, { replace: true });
      }
    },
  });
  const { mutate } = pair;

  useEffect(() => {
    // Pairing codes are single-use: never post twice (e.g. StrictMode re-running effects).
    if (!code || started.current) return;
    started.current = true;
    void navigate(location.pathname, { replace: true }); // drop the code from the address bar
    mutate(code);
  }, [code, mutate, navigate, location.pathname]);

  return (
    <div className="mt-10 flex max-w-md flex-col gap-4">
      <PageTitle>{t('pair.title')}</PageTitle>
      {!code ? (
        <FormError>{t('pair.missing')}</FormError>
      ) : pair.isError ? (
        <FormError>{errorMessage(t, pair.error)}</FormError>
      ) : (
        <p className="text-muted">{t('pair.working')}</p>
      )}
    </div>
  );
}
