import type { Server } from 'socket.io';
import type { CredentialRevoked } from '@beer/shared';
import type { Db } from '../db/client.ts';
import { listParticipants } from '../domain/participants.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot, type Presence } from '../domain/snapshots.ts';

/** Every socket of a room joins this, whatever its role. */
export const roomChannel = (code: string) => `room:${code}`;
export const hostChannel = (code: string) => `room:${code}:host`;
export const participantChannel = (code: string, participantId: string) =>
  `room:${code}:p:${participantId}`;
export const remoteChannel = (code: string, remoteId: string) => `room:${code}:r:${remoteId}`;

/** Reference-counted presence: a phone may have several tabs open. */
class Counter {
  private readonly counts = new Map<string, number>();

  has = (id: string): boolean => (this.counts.get(id) ?? 0) > 0;

  /** Returns true when `id` just came online. */
  up(id: string): boolean {
    const count = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, count);
    return count === 1;
  }

  /** Returns true when `id` just went offline. */
  down(id: string): boolean {
    const count = (this.counts.get(id) ?? 0) - 1;
    if (count <= 0) this.counts.delete(id);
    else this.counts.set(id, count);
    return count <= 0;
  }
}

/**
 * Tracks presence and pushes whole, role-filtered snapshots after every
 * change (DESIGN.md §7.2). Works without a socket server attached (tests,
 * REST-only use): broadcasts are then no-ops.
 */
export class RoomHub implements Presence {
  private io: Server | null = null;
  private readonly tasters = new Counter();
  private readonly remotes = new Counter();
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  attach(io: Server): void {
    this.io = io;
  }

  isOnline = (participantId: string): boolean => this.tasters.has(participantId);
  isRemoteOnline = (remoteId: string): boolean => this.remotes.has(remoteId);

  connected(participantId: string): boolean {
    return this.tasters.up(participantId);
  }

  disconnected(participantId: string): boolean {
    return this.tasters.down(participantId);
  }

  remoteConnected(remoteId: string): boolean {
    return this.remotes.up(remoteId);
  }

  remoteDisconnected(remoteId: string): boolean {
    return this.remotes.down(remoteId);
  }

  /** Sends fresh snapshots to everyone connected to the room. */
  broadcast(code: string): void {
    const io = this.io;
    if (!io) return;
    const room = findRoomByCode(this.db, code);
    if (!room) return;
    io.to(hostChannel(code)).emit('snapshot', loadHostSnapshot(this.db, room, this));
    for (const participant of listParticipants(this.db, room.id)) {
      if (!this.isOnline(participant.id)) continue;
      io.to(participantChannel(code, participant.id)).emit(
        'snapshot',
        loadTasterSnapshot(this.db, room, participant),
      );
    }
  }

  /** Presence changes only matter to the host. */
  broadcastHost(code: string): void {
    const io = this.io;
    if (!io) return;
    const room = findRoomByCode(this.db, code);
    if (!room) return;
    io.to(hostChannel(code)).emit('snapshot', loadHostSnapshot(this.db, room, this));
  }

  /**
   * Tells sockets holding a credential that no longer works, then drops them
   * (DESIGN.md §10.2 `credentialRevoked`). Their client reconnects with
   * whatever credentials it still has.
   */
  revoke(channel: string, kind: CredentialRevoked['kind']): void {
    const io = this.io;
    if (!io) return;
    const payload: CredentialRevoked = { kind };
    io.to(channel).emit('credentialRevoked', payload);
    io.in(channel).disconnectSockets(true);
  }

  /** The room was deleted (DESIGN.md §3.7): tell everyone, then drop them. */
  cancelled(code: string): void {
    const io = this.io;
    if (!io) return;
    io.to(roomChannel(code)).emit('roomCancelled', {});
    io.in(roomChannel(code)).disconnectSockets(true);
  }
}
