import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { CreateRoomInput } from '@beer/shared';
import { buildApp, type AppDeps } from '../app.ts';
import { loadConfig } from '../config.ts';
import { openDb, type Db } from '../db/client.ts';

export const migrationsPath = path.resolve(import.meta.dirname, '../../drizzle');

export type TestApp = { app: FastifyInstance; db: Db; close: () => Promise<void> };

/** A fresh app on an in-memory database. */
export async function createTestApp(
  env: Record<string, string> = {},
  deps: Omit<AppDeps, 'config' | 'db'> = {},
): Promise<TestApp> {
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_PATH: ':memory:', ...env });
  const db = openDb(':memory:', migrationsPath);
  const app = await buildApp({ config, db, ...deps });
  return {
    app,
    db,
    close: async () => {
      await app.close();
      if (db.$client.open) db.$client.close();
    },
  };
}

export const validRoomInput = (): CreateRoomInput => ({
  name: 'Jólabjórsmökkun 2026',
  password: 'skal26',
  orderMode: 'RANDOM',
  theme: 'CHRISTMAS',
  criteria: [
    { name: 'Útlit', weight: 10 },
    { name: 'Ilmur', weight: 25 },
    { name: 'Bragð', weight: 40 },
    { name: 'Munnáferð', weight: 10 },
    { name: 'Heildarmat', weight: 15 },
  ],
  beers: [
    {
      source: 'VINBUDIN',
      externalId: '28304',
      name: 'Úlfur IPA',
      brewery: 'Borg Brugghús',
      style: 'IPA',
      abv: 5.9,
      volumeMl: 330,
      country: 'Ísland',
      ibu: null,
      description: null,
      imageUrl: null,
    },
    {
      source: 'MANUAL',
      externalId: null,
      name: 'Heimabrugg',
      brewery: null,
      style: null,
      abv: null,
      volumeMl: null,
      country: null,
      ibu: null,
      description: null,
      imageUrl: null,
    },
  ],
});
