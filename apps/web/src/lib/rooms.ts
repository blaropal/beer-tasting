import { MAX_STATUS_ROOMS, roomStatusResponseSchema } from '@beer/shared';
import { apiJson, apiVoid } from './api.ts';
import {
  forgetRoom,
  getCredentials,
  listMyTastings,
  setTastingStatus,
  type MyTasting,
} from './storage.ts';

/**
 * A token this device holds for the room. The host token never expires; a
 * remote can be revoked while the same phone keeps tasting, so it comes last.
 */
function anyToken(code: string): string | undefined {
  const { host, remote, participant } = getCredentials(code);
  return host ?? participant ?? remote;
}

/** The token that may cancel the room: the host token or a host remote token. */
export function hostToken(code: string): string | undefined {
  const { host, remote } = getCredentials(code);
  return host ?? remote;
}

/** Deletes an unfinished tasting (DESIGN.md §3.7), then forgets it on this device. */
export async function cancelRoom(code: string): Promise<void> {
  const token = hostToken(code);
  await apiVoid(`/rooms/${code}`, { method: 'DELETE', ...(token && { token }) });
  forgetRoom(code);
}

/**
 * Brings "My tastings" up to date (DESIGN.md §3.6): statuses are refreshed and
 * rooms that no longer exist are forgotten. Rows without a token are left alone.
 */
export async function refreshMyTastings(): Promise<MyTasting[]> {
  const rooms = listMyTastings()
    .slice(0, MAX_STATUS_ROOMS)
    .flatMap((t) => {
      const token = anyToken(t.code);
      return token ? [{ code: t.code, token }] : [];
    });
  if (rooms.length === 0) return listMyTastings();
  const response = await apiJson('/rooms/status', roomStatusResponseSchema, {
    method: 'POST',
    body: { rooms },
  });
  for (const { code, status } of response.rooms) {
    if (status === 'GONE') forgetRoom(code);
    else setTastingStatus(code, status);
  }
  return listMyTastings();
}
