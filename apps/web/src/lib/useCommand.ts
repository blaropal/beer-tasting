import { useCallback, useState } from 'react';
import type { CommandAck } from '@beer/shared';
import type { RoomConnection } from './socket.ts';

/**
 * Runs socket commands one at a time and keeps the last failure, so screens
 * can disable buttons while waiting and show what went wrong.
 */
export function useCommand(command: RoomConnection['command']) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<Extract<CommandAck, { ok: false }>['error'] | null>(null);

  const run = useCallback(
    async (name: string, payload: unknown = {}): Promise<boolean> => {
      setPending(name);
      setError(null);
      const ack = await command(name, payload);
      setPending(null);
      if (!ack.ok) setError(ack.error);
      return ack.ok;
    },
    [command],
  );

  return { run, pending, error, clearError: () => setError(null) };
}
