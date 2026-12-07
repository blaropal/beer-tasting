import type { FastifyRequest } from 'fastify';
import type { RoomRow } from '../db/schema.ts';
import { tokenMatches } from '../security.ts';

export function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/** Host control (DESIGN.md §9.4). Host remote tokens are added in milestone 7. */
export function isHost(request: FastifyRequest, room: RoomRow): boolean {
  const token = bearerToken(request);
  return token !== null && tokenMatches(token, room.hostTokenHash);
}
