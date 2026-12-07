import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { healthResponseSchema } from '@beer/shared';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb, type Db } from './db/client.ts';
import { appMeta, META_KEYS } from './db/schema.ts';

const migrationsPath = path.resolve(import.meta.dirname, '../drizzle');

async function setup(env: Record<string, string> = {}) {
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_PATH: ':memory:', ...env });
  const db = openDb(':memory:', migrationsPath);
  const app = await buildApp({ config, db });
  return { app, db };
}

describe('GET /api/health', () => {
  let app: FastifyInstance;
  let db: Db;

  beforeEach(async () => {
    ({ app, db } = await setup());
  });
  afterEach(async () => {
    await app.close();
    if (db.$client.open) db.$client.close();
  });

  it('reports ok with no catalog sync yet', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(healthResponseSchema.parse(res.json())).toEqual({ ok: true, catalogSyncedAt: null });
  });

  it('reports the last catalog sync time', async () => {
    const at = '2026-12-07T06:00:00.000Z';
    db.insert(appMeta).values({ key: META_KEYS.catalogSyncedAt, value: at, updatedAt: at }).run();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.json()).toEqual({ ok: true, catalogSyncedAt: at });
  });

  it('returns 503 when the database is unavailable', async () => {
    db.$client.close();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ ok: false, catalogSyncedAt: null });
  });
});

describe('unknown routes', () => {
  it('return the uniform error shape for API paths', async () => {
    const { app, db } = await setup();
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    await app.close();
    db.$client.close();
  });
});

describe('SPA serving', () => {
  let webDist: string;

  beforeEach(() => {
    webDist = fs.mkdtempSync(path.join(os.tmpdir(), 'beer-web-'));
    fs.writeFileSync(path.join(webDist, 'index.html'), '<!doctype html><title>SPA</title>');
  });
  afterEach(() => {
    fs.rmSync(webDist, { recursive: true, force: true });
  });

  it('serves index.html for client-side routes but not for /api', async () => {
    const { app, db } = await setup({ WEB_DIST_PATH: webDist });

    const page = await app.inject({ method: 'GET', url: '/room/K7QF2M/taste' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<title>SPA</title>');

    const api = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });

    await app.close();
    db.$client.close();
  });
});
