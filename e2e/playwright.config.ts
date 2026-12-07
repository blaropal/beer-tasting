import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const port = 4173;

/**
 * End-to-end tests (DESIGN.md §12): the built SPA served by the real server
 * on a fresh database, driven by one desktop host and phone-sized tasters.
 */
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'pnpm --filter @beer/web build && node apps/server/src/index.ts',
    cwd: root,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      LOG_LEVEL: 'warn',
      CATALOG_SYNC: 'off',
      DATABASE_PATH: path.join(root, 'e2e/.data', `e2e-${Date.now()}.db`),
      MIGRATIONS_PATH: path.join(root, 'apps/server/drizzle'),
      WEB_DIST_PATH: path.join(root, 'apps/web/dist'),
    },
  },
});
