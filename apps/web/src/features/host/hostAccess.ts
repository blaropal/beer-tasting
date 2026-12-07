import { setCredential, setRoomPassword } from '../../lib/storage.ts';

/**
 * Host links carry the host token (and the room password, for the lobby's
 * "show" toggle) in the URL fragment, which never reaches the server or its
 * logs (DESIGN.md §9.2): /room/K7QF2M/host#t=<token>&p=<password>
 */
export function buildHostLink(
  origin: string,
  code: string,
  token: string,
  password: string | null,
) {
  const params = new URLSearchParams({ t: token });
  if (password) params.set('p', password);
  return `${origin}/room/${code}/host#${params.toString()}`;
}

/** Stores credentials from a host-link fragment. Returns true if the fragment had a token. */
export function consumeHostFragment(code: string, hash: string): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('t');
  if (!token) return false;
  setCredential(code, 'host', token);
  const password = params.get('p');
  if (password) setRoomPassword(code, password);
  return true;
}
