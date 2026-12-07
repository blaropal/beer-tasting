import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_PATH: z.string().min(1).default('./data/beer-tasting.db'),
  MIGRATIONS_PATH: z.string().min(1).default('./drizzle'),
  /** Built SPA to serve in production. Unset = API only (dev uses the Vite server). */
  WEB_DIST_PATH: z.string().min(1).optional(),
  /** Trust X-Forwarded-For from a reverse proxy (Fly.io) for client IPs. */
  TRUST_PROXY: z
    .enum(['true', 'false', '1', '0'])
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  /** Download the Vínbúðin catalog daily (DESIGN.md §6.3). Off: manual entry only. */
  CATALOG_SYNC: z.enum(['on', 'off']).optional(),
  /** Cache of background-free product images (DESIGN.md §6.3). */
  IMAGE_CACHE_DIR: z.string().min(1).default('./data/images'),
  /** Where nightly database copies go (DESIGN.md §13.2). Unset = no backups. */
  BACKUP_DIR: z.string().min(1).optional(),
  /** Gate for room creation (DESIGN.md §9.1). Unset = open. */
  CREATOR_PASSCODE: z.string().min(1).optional(),
});

export type Config = {
  env: 'development' | 'production' | 'test';
  host: string;
  port: number;
  logLevel: z.infer<typeof envSchema>['LOG_LEVEL'];
  databasePath: string;
  migrationsPath: string;
  webDistPath: string | undefined;
  trustProxy: boolean;
  catalogSync: boolean;
  backupDir: string | undefined;
  imageCacheDir: string;
  creatorPasscode: string | undefined;
};

/** Parses environment variables. Relative paths resolve against `cwd` (the server package). */
export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const e = parsed.data;
  const resolve = (p: string) => (p === ':memory:' ? p : path.resolve(cwd, p));
  return {
    env: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    databasePath: resolve(e.DATABASE_PATH),
    migrationsPath: resolve(e.MIGRATIONS_PATH),
    webDistPath: e.WEB_DIST_PATH === undefined ? undefined : resolve(e.WEB_DIST_PATH),
    trustProxy: e.TRUST_PROXY,
    // Tests never reach out to Vínbúðin unless explicitly asked to.
    catalogSync: (e.CATALOG_SYNC ?? (e.NODE_ENV === 'test' ? 'off' : 'on')) === 'on',
    imageCacheDir: resolve(e.IMAGE_CACHE_DIR),
    backupDir: e.BACKUP_DIR === undefined ? undefined : resolve(e.BACKUP_DIR),
    creatorPasscode: e.CREATOR_PASSCODE,
  };
}
