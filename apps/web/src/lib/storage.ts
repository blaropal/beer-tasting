import { z } from 'zod';
import { isLocale, roomCodeSchema, roomStatusSchema, type Locale } from '@beer/shared';

/**
 * Device-local persistence (DESIGN.md §3.6, §9.2): UI language, room
 * credentials and the "My tastings" list. localStorage can be missing or
 * throw (private mode, blocked storage), so every access is guarded and
 * corrupt data is treated as absent.
 */

const PREFIX = 'beer-tasting:';
const KEYS = {
  locale: `${PREFIX}locale`,
  myTastings: `${PREFIX}my-tastings`,
  credentials: (code: string) => `${PREFIX}credentials:${code}`,
};

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage unavailable or full: the app keeps working without persistence.
  }
}

function readJson<T>(key: string, schema: z.ZodType<T>): T | null {
  const raw = read(key);
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// --- Language -------------------------------------------------------------

export function getStoredLocale(): Locale | null {
  const value = read(KEYS.locale);
  return isLocale(value) ? value : null;
}

export function setStoredLocale(locale: Locale): void {
  write(KEYS.locale, locale);
}

// --- Credentials ----------------------------------------------------------

export const CREDENTIAL_KINDS = ['host', 'remote', 'participant'] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];

const credentialsSchema = z.object({
  host: z.string().min(1).optional(),
  remote: z.string().min(1).optional(),
  participant: z.string().min(1).optional(),
});
export type RoomCredentials = z.infer<typeof credentialsSchema>;

export function getCredentials(code: string): RoomCredentials {
  return readJson(KEYS.credentials(code), credentialsSchema) ?? {};
}

export function setCredential(code: string, kind: CredentialKind, token: string): void {
  write(KEYS.credentials(code), JSON.stringify({ ...getCredentials(code), [kind]: token }));
}

export function clearCredential(code: string, kind: CredentialKind): void {
  const next = { ...getCredentials(code) };
  delete next[kind];
  write(KEYS.credentials(code), Object.keys(next).length > 0 ? JSON.stringify(next) : null);
}

// --- My tastings ----------------------------------------------------------

export const TASTING_ROLES = ['host', 'remote', 'taster'] as const;
export type TastingRole = (typeof TASTING_ROLES)[number];

const myTastingSchema = z.object({
  code: roomCodeSchema,
  name: z.string(),
  status: roomStatusSchema,
  roles: z.array(z.enum(TASTING_ROLES)),
  updatedAt: z.string(),
});
export type MyTasting = z.infer<typeof myTastingSchema>;

/** Most recently updated first. Invalid entries are dropped individually. */
export function listMyTastings(): MyTasting[] {
  const entries = readJson(KEYS.myTastings, z.array(z.unknown())) ?? [];
  return entries
    .flatMap((entry) => {
      const parsed = myTastingSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export type MyTastingUpdate = {
  code: string;
  name: string;
  status: MyTasting['status'];
  role: TastingRole;
};

/** Adds or updates a room; roles accumulate (a host's phone can also be a taster). */
export function rememberTasting(update: MyTastingUpdate, now: Date = new Date()): void {
  const all = listMyTastings();
  const existing = all.find((t) => t.code === update.code);
  const roles = existing?.roles.includes(update.role)
    ? existing.roles
    : [...(existing?.roles ?? []), update.role];
  const entry: MyTasting = {
    code: update.code,
    name: update.name,
    status: update.status,
    roles,
    updatedAt: now.toISOString(),
  };
  write(KEYS.myTastings, JSON.stringify([entry, ...all.filter((t) => t.code !== update.code)]));
}

export function forgetTasting(code: string): void {
  write(KEYS.myTastings, JSON.stringify(listMyTastings().filter((t) => t.code !== code)));
}
