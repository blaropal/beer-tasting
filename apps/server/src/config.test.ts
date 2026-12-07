import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const cwd = path.resolve('/srv/app');

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig({}, cwd);
    expect(config).toEqual({
      env: 'development',
      host: '0.0.0.0',
      port: 3000,
      logLevel: 'info',
      databasePath: path.resolve(cwd, 'data/beer-tasting.db'),
      migrationsPath: path.resolve(cwd, 'drizzle'),
      webDistPath: undefined,
      trustProxy: false,
      catalogSync: true,
      backupDir: undefined,
      imageCacheDir: path.resolve(cwd, 'data/images'),
      creatorPasscode: undefined,
    });
  });

  it('reads overrides and keeps :memory: as-is', () => {
    const config = loadConfig(
      {
        NODE_ENV: 'production',
        PORT: '8080',
        DATABASE_PATH: ':memory:',
        WEB_DIST_PATH: '../web/dist',
        CREATOR_PASSCODE: 'hunter2',
      },
      cwd,
    );
    expect(config.env).toBe('production');
    expect(config.port).toBe(8080);
    expect(config.databasePath).toBe(':memory:');
    expect(config.webDistPath).toBe(path.resolve(cwd, '../web/dist'));
    expect(config.creatorPasscode).toBe('hunter2');
  });

  it('rejects invalid values', () => {
    expect(() => loadConfig({ PORT: 'abc' }, cwd)).toThrow(/PORT/);
    expect(() => loadConfig({ NODE_ENV: 'staging' }, cwd)).toThrow(/NODE_ENV/);
  });
});
