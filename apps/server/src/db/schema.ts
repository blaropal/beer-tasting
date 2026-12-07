import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { BEER_SOURCES, ORDER_MODES, ROOM_STATUSES } from '@beer/shared';

/**
 * Database schema (DESIGN.md §8). IDs are ULIDs, timestamps UTC ISO strings.
 * Tables for participants, rounds and score sheets arrive with milestones 4–5.
 */

/** Small key/value store for app-level state, e.g. `catalog_synced_at`. */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const META_KEYS = {
  catalogSyncedAt: 'catalog_synced_at',
} as const;

export const rooms = sqliteTable('rooms', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  hostTokenHash: text('host_token_hash').notNull(),
  status: text('status', { enum: ROOM_STATUSES }).notNull().default('LOBBY'),
  orderMode: text('order_mode', { enum: ORDER_MODES }).notNull(),
  currentRoundIndex: integer('current_round_index'),
  createdAt: text('created_at').notNull(),
  startedAt: text('started_at'),
  finishedAt: text('finished_at'),
});

export const criteria = sqliteTable(
  'criteria',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    weight: integer('weight').notNull(),
    position: integer('position').notNull(),
  },
  (t) => [uniqueIndex('criteria_room_position').on(t.roomId, t.position)],
);

export const beers = sqliteTable(
  'beers',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    source: text('source', { enum: BEER_SOURCES }).notNull(),
    externalId: text('external_id'),
    name: text('name').notNull(),
    brewery: text('brewery'),
    style: text('style'),
    abv: real('abv'),
    volumeMl: integer('volume_ml'),
    country: text('country'),
    ibu: integer('ibu'),
    description: text('description'),
    imageUrl: text('image_url'),
    configPosition: integer('config_position').notNull(),
    tastingPosition: integer('tasting_position'),
    skipped: integer('skipped', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    index('beers_room').on(t.roomId),
    uniqueIndex('beers_room_catalog')
      .on(t.roomId, t.source, t.externalId)
      .where(sql`${t.externalId} IS NOT NULL`),
  ],
);

export type RoomRow = typeof rooms.$inferSelect;
export type CriterionRow = typeof criteria.$inferSelect;
export type BeerRow = typeof beers.$inferSelect;
