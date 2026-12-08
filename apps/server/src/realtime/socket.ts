import type { FastifyInstance } from 'fastify';
import { Server, type DefaultEventsMap, type Socket } from 'socket.io';
import {
  commandSchemas,
  isHostCommand,
  roomCodeSchema,
  socketAuthSchema,
  type CommandAck,
  type CommandName,
} from '@beer/shared';
import type { Db } from '../db/client.ts';
import {
  findParticipant,
  findParticipantByToken,
  touchParticipant,
} from '../domain/participants.ts';
import { findRemoteByToken, touchRemote } from '../domain/pairing.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot } from '../domain/snapshots.ts';
import { tokenMatches } from '../security.ts';
import { fail, reloadRoom, type CommandHandler, type CommandHandlers } from './commands.ts';
import {
  hostChannel,
  participantChannel,
  remoteChannel,
  roomChannel,
  type RoomHub,
} from './hub.ts';

type SocketData = {
  code: string;
  isHost: boolean;
  /** Set when host control comes from a paired remote rather than the host token. */
  remoteId: string | null;
  participantId: string | null;
};
type RoomSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

/**
 * Socket.IO server (DESIGN.md §10.2). The handshake carries the room code
 * and any tokens this device holds; the socket joins one channel per role
 * it proves, and receives a snapshot per role on connect.
 */
export function attachSockets(
  app: FastifyInstance,
  deps: { db: Db; hub: RoomHub; handlers: CommandHandlers; now?: () => number },
): Server {
  const { db, hub, handlers } = deps;
  const clock = () => new Date((deps.now ?? Date.now)());
  const io = new Server(app.server, { path: '/socket.io', serveClient: false });
  hub.attach(io);

  app.addHook('onClose', async () => {
    io.disconnectSockets(true);
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });

  io.use((socket, next) => {
    const auth = socketAuthSchema.safeParse(socket.handshake.auth);
    const code = auth.success ? roomCodeSchema.safeParse(auth.data.code.toUpperCase()) : null;
    const room = code?.success ? findRoomByCode(db, code.data) : undefined;
    if (!auth.success || !room) return next(new Error('ROOM_NOT_FOUND'));

    const { host, remote, participant } = auth.data.tokens;
    const hostOk = host !== undefined && tokenMatches(host, room.hostTokenHash);
    const remoteRow = remote !== undefined ? findRemoteByToken(db, room.id, remote) : undefined;
    const me =
      participant !== undefined ? findParticipantByToken(db, room.id, participant) : undefined;
    const isHost = hostOk || remoteRow !== undefined;
    if (!isHost && !me) return next(new Error('UNAUTHORIZED'));

    (socket as RoomSocket).data = {
      code: room.code,
      isHost,
      remoteId: hostOk ? null : (remoteRow?.id ?? null),
      participantId: me?.id ?? null,
    };
    next();
  });

  io.on('connection', (raw) => {
    const socket = raw as RoomSocket;
    const { code, isHost, remoteId, participantId } = socket.data;
    const room = findRoomByCode(db, code);
    if (!room) {
      socket.disconnect(true);
      return;
    }

    void socket.join(roomChannel(code));
    if (isHost) {
      void socket.join(hostChannel(code));
      if (remoteId) {
        void socket.join(remoteChannel(code, remoteId));
        touchRemote(db, remoteId, clock());
        hub.remoteConnected(remoteId);
        socket.on('disconnect', () => {
          touchRemote(db, remoteId, clock());
          if (hub.remoteDisconnected(remoteId)) hub.broadcastHost(code);
        });
      }
      socket.emit('snapshot', loadHostSnapshot(db, room, hub));
      if (remoteId) hub.broadcastHost(code);
    }
    if (participantId) {
      void socket.join(participantChannel(code, participantId));
      touchParticipant(db, participantId, clock());
      const cameOnline = hub.connected(participantId);
      const participant = findParticipant(db, room.id, participantId);
      if (participant) socket.emit('snapshot', loadTasterSnapshot(db, room, participant));
      if (cameOnline) hub.broadcastHost(code);

      socket.on('disconnect', () => {
        touchParticipant(db, participantId, clock());
        if (hub.disconnected(participantId)) hub.broadcastHost(code);
      });
    }

    for (const name of Object.keys(commandSchemas) as CommandName[]) {
      socket.on(name, async (payload: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return;
        const reply = ack as (result: CommandAck) => void;
        reply(await dispatch(name, payload));
      });
    }

    async function dispatch(name: CommandName, payload: unknown): Promise<CommandAck> {
      if (isHostCommand(name) ? !isHost : !participantId) {
        return fail('FORBIDDEN', `${name} is not allowed for this connection`);
      }
      const parsed = commandSchemas[name].safeParse(payload ?? {});
      if (!parsed.success) return fail('VALIDATION', parsed.error.message);
      const handler = handlers[name] as CommandHandler<typeof name> | undefined;
      if (!handler) return fail('NOT_FOUND', `${name} is not available yet`);

      const current = reloadRoom(db, code);
      if (!current) return fail('ROOM_NOT_FOUND');
      try {
        const result = await handler(
          { db, hub, room: current, isHost, participantId, now: clock() },
          parsed.data as never,
        );
        if (result.ok && result.changed !== false) hub.broadcast(code);
        if (!result.ok) return { ok: false, error: result.error };
        return result.data === undefined ? { ok: true } : { ok: true, data: result.data };
      } catch (err) {
        app.log.error({ err, command: name }, 'command failed');
        return fail('INTERNAL', 'Command failed');
      }
    }
  });

  return io;
}
