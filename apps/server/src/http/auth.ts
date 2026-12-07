import type { FastifyRequest } from 'fastify';
import type { Db } from '../db/client.ts';
import type { RoomRow } from '../db/schema.ts';
import { findRemoteByToken } from '../domain/pairing.ts';
import { tokenMatches } from '../security.ts';

export function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/** True for the room's host token or a paired, non-revoked host remote (DESIGN.md §9.4). */
export function hostTokenValid(db: Db, room: RoomRow, token: string): boolean {
  return (
    tokenMatches(token, room.hostTokenHash) || findRemoteByToken(db, room.id, token) !== undefined
  );
}

export function isHost(db: Db, request: FastifyRequest, room: RoomRow): boolean {
  const token = bearerToken(request);
  return token !== null && hostTokenValid(db, room, token);
}
