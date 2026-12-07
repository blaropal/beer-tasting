import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import {
  createRoomResponseSchema,
  joinResponseSchema,
  snapshotEventSchema,
  type CommandAck,
  type CreateRoomInput,
  type HostSnapshot,
  type SnapshotEvent,
  type TasterSnapshot,
} from '@beer/shared';
import type { TestApp } from './helpers.ts';
import { validRoomInput } from './helpers.ts';

/** Helpers for tests that talk to a listening server over Socket.IO. */

export async function listen(t: TestApp): Promise<string> {
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = t.app.server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

export async function createRoom(t: TestApp, input: CreateRoomInput = validRoomInput()) {
  const res = await t.app.inject({ method: 'POST', url: '/api/rooms', payload: input });
  return createRoomResponseSchema.parse(res.json());
}

export async function joinAs(t: TestApp, code: string, displayName: string) {
  const res = await t.app.inject({
    method: 'POST',
    url: `/api/rooms/${code}/join`,
    payload: { password: 'skal26', displayName },
  });
  return joinResponseSchema.parse(res.json());
}

export type TestClient = {
  socket: Socket;
  /** All snapshots received so far, newest last. */
  snapshots: SnapshotEvent[];
  next: <T extends SnapshotEvent>(predicate?: (s: SnapshotEvent) => boolean) => Promise<T>;
  command: (name: string, payload?: unknown) => Promise<CommandAck>;
  close: () => void;
};

export function client(
  url: string,
  auth: { code: string; tokens: { host?: string; participant?: string } },
): TestClient {
  const socket = connect(url, {
    path: '/socket.io',
    auth,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  const snapshots: SnapshotEvent[] = [];
  const waiters: {
    predicate: (s: SnapshotEvent) => boolean;
    resolve: (s: SnapshotEvent) => void;
  }[] = [];
  socket.on('snapshot', (raw: unknown) => {
    const snapshot = snapshotEventSchema.parse(raw);
    snapshots.push(snapshot);
    for (const w of [...waiters]) {
      if (w.predicate(snapshot)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(snapshot);
      }
    }
  });
  return {
    socket,
    snapshots,
    next: <T extends SnapshotEvent>(predicate: (s: SnapshotEvent) => boolean = () => true) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timed out waiting for snapshot')), 2000);
        waiters.push({
          predicate,
          resolve: (s) => {
            clearTimeout(timer);
            resolve(s as T);
          },
        });
      }),
    command: (name, payload = {}) =>
      socket.timeout(2000).emitWithAck(name, payload) as Promise<CommandAck>,
    close: () => socket.close(),
  };
}

export function connectError(url: string, auth: unknown): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(url, {
      path: '/socket.io',
      auth: auth as Record<string, unknown>,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    socket.on('connect_error', (err) => {
      socket.close();
      resolve(err.message);
    });
    socket.on('connect', () => {
      socket.close();
      resolve('connected');
    });
  });
}

export const isHost = (s: SnapshotEvent): s is HostSnapshot => s.role === 'host';
export const isTaster = (s: SnapshotEvent): s is TasterSnapshot => s.role === 'taster';
