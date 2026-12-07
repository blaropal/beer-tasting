import { useCallback, useState } from 'react';
import {
  clearCredential,
  getCredentials,
  type CredentialKind,
  type RoomCredentials,
} from './storage.ts';

/**
 * This device's tokens for a room, as React state, so dropping one (e.g.
 * after a revoke) re-renders and reconnects with what is left.
 */
export function useCredentials(code: string) {
  const [credentials, setCredentials] = useState<RoomCredentials>(() => getCredentials(code));
  const drop = useCallback(
    (kind: CredentialKind) => {
      clearCredential(code, kind);
      setCredentials(getCredentials(code));
    },
    [code],
  );
  return { credentials, drop };
}
