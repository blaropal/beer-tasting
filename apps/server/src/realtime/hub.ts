import type { Server } from 'socket.io';
import type { Db } from '../db/client.ts';
import { listParticipants } from '../domain/participants.ts';
import { findRoomByCode } from '../domain/rooms.ts';
import { loadHostSnapshot, loadTasterSnapshot } from '../domain/snapshots.ts';

export const hostChannel = (code: string) => `room:${code}:host`;
export const participantChannel = (code: string, participantId: string) =>
  `room:${code}:p:${participantId}`;

/**
 * Tracks presence and pushes whole, role-filtered snapshots after every
 * change (DESIGN.md §7.2). Works without a socket server attached (tests,
 * REST-only use): broadcasts are then no-ops.
 */
export class RoomHub {
  private io: Server | null = null;
  /** participantId → number of open sockets. */
  private readonly sockets = new Map<string, number>();
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  attach(io: Server): void {
    this.io = io;
  }

  isOnline = (participantId: string): boolean => (this.sockets.get(participantId) ?? 0) > 0;

  /** Returns true when the participant just came online. */
  connected(participantId: string): boolean {
    const count = (this.sockets.get(participantId) ?? 0) + 1;
    this.sockets.set(participantId, count);
    return count === 1;
  }

  /** Returns true when the participant just went offline. */
  disconnected(participantId: string): boolean {
    const count = (this.sockets.get(participantId) ?? 0) - 1;
    if (count <= 0) this.sockets.delete(participantId);
    else this.sockets.set(participantId, count);
    return count <= 0;
  }

  /** Sends fresh snapshots to everyone connected to the room. */
  broadcast(code: string): void {
    const io = this.io;
    if (!io) return;
    const room = findRoomByCode(this.db, code);
    if (!room) return;
    io.to(hostChannel(code)).emit('snapshot', loadHostSnapshot(this.db, room, this.isOnline));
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
    io.to(hostChannel(code)).emit('snapshot', loadHostSnapshot(this.db, room, this.isOnline));
  }
}
