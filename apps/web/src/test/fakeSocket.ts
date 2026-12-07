import { act } from '@testing-library/react';
import type { CommandAck, SnapshotEvent } from '@beer/shared';

type Listener = (...args: unknown[]) => void;

/**
 * Stand-in for a socket.io-client Socket. Installed for every web test via
 * vi.mock in setup.ts; tests drive the "server" side with the helpers.
 */
export class FakeSocket {
  readonly options: { auth?: unknown; path?: string };
  connected = false;
  readonly sent: { name: string; payload: unknown }[] = [];
  /** How the fake server answers commands. */
  respond: (name: string, payload: unknown) => CommandAck = () => ({ ok: true });
  private readonly listeners = new Map<string, Listener[]>();

  constructor(options: { auth?: unknown; path?: string } = {}) {
    this.options = options;
  }

  on(event: string, fn: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
    return this;
  }

  removeAllListeners() {
    this.listeners.clear();
    return this;
  }

  disconnect() {
    this.connected = false;
    return this;
  }

  timeout() {
    return this;
  }

  async emitWithAck(name: string, payload: unknown): Promise<CommandAck> {
    this.sent.push({ name, payload });
    return this.respond(name, payload);
  }

  // --- Server side ---------------------------------------------------------

  fire(event: string, ...args: unknown[]) {
    act(() => {
      for (const fn of this.listeners.get(event) ?? []) fn(...args);
    });
  }

  serverConnect() {
    this.connected = true;
    this.fire('connect');
  }

  serverDisconnect() {
    this.connected = false;
    this.fire('disconnect');
  }

  serverSnapshot(snapshot: SnapshotEvent) {
    if (!this.connected) this.serverConnect();
    this.fire('snapshot', snapshot);
  }

  serverReject(message: 'UNAUTHORIZED' | 'ROOM_NOT_FOUND') {
    this.fire('connect_error', new Error(message));
  }
}

export const fakeSockets: FakeSocket[] = [];

export function fakeIo(options?: { auth?: unknown; path?: string }) {
  const socket = new FakeSocket(options);
  fakeSockets.push(socket);
  return socket;
}

/** The most recently opened socket; throws if none was opened. */
export function lastSocket(): FakeSocket {
  const socket = fakeSockets.at(-1);
  if (!socket) throw new Error('no socket was opened');
  return socket;
}
