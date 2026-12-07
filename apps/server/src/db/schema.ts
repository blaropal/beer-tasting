import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Small key/value store for app-level state, e.g. `catalog_synced_at`
 * (milestone 8). Room tables arrive in later milestones (DESIGN.md §8).
 */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const META_KEYS = {
  catalogSyncedAt: 'catalog_synced_at',
} as const;
