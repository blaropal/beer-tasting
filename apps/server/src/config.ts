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
    creatorPasscode: e.CREATOR_PASSCODE,
  };
}
