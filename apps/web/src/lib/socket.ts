import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  snapshotEventSchema,
  type CommandAck,
  type HostSnapshot,
  type TasterSnapshot,
} from '@beer/shared';

export type ConnectionError = 'UNAUTHORIZED' | 'ROOM_NOT_FOUND';

export type RoomConnection = {
  host: HostSnapshot | null;
  taster: TasterSnapshot | null;
  /** True while the socket is connected. */
  connected: boolean;
  /** Set when the server refused the handshake; reconnecting won't help. */
  error: ConnectionError | null;
  command: (name: string, payload?: unknown) => Promise<CommandAck>;
};

const COMMAND_TIMEOUT_MS = 8000;

/**
 * Live connection to a room (DESIGN.md §7.2, §11.5). The server pushes whole
 * snapshots; the latest one per role is the UI's single source of truth.
 * Socket.IO reconnects by itself and the server re-sends snapshots on connect.
 */
export function useRoomConnection(
  code: string,
  tokens: { host?: string | undefined; participant?: string | undefined },
): RoomConnection {
  const { host: hostToken, participant: participantToken } = tokens;
  const [host, setHost] = useState<HostSnapshot | null>(null);
  const [taster, setTaster] = useState<TasterSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<ConnectionError | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!hostToken && !participantToken) return;
    const socket = io({
      path: '/socket.io',
      auth: {
        code,
        tokens: {
          ...(hostToken && { host: hostToken }),
          ...(participantToken && { participant: participantToken }),
        },
      },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setError(null);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err: Error) => {
      setConnected(false);
      if (err.message === 'UNAUTHORIZED' || err.message === 'ROOM_NOT_FOUND') {
        setError(err.message);
        socket.disconnect(); // a rejected handshake won't succeed on retry
      }
    });
    socket.on('snapshot', (raw: unknown) => {
      const parsed = snapshotEventSchema.safeParse(raw);
      if (!parsed.success) return;
      if (parsed.data.role === 'host') setHost(parsed.data);
      else setTaster(parsed.data);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code, hostToken, participantToken]);

  const command = useCallback(async (name: string, payload: unknown = {}): Promise<CommandAck> => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      return { ok: false, error: { code: 'INTERNAL', message: 'Not connected' } };
    }
    try {
      return (await socket.timeout(COMMAND_TIMEOUT_MS).emitWithAck(name, payload)) as CommandAck;
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: 'No response' } };
    }
  }, []);

  return { host, taster, connected, error, command };
}
