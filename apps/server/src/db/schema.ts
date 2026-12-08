import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { BEER_SOURCES, ORDER_MODES, ROOM_STATUSES, ROUND_STATUSES } from '@beer/shared';

/**
 * Database schema (DESIGN.md §8). IDs are ULIDs, timestamps UTC ISO strings.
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
  /** Last host command or sheet submit; drives the 30-day IN_PROGRESS clean-up (DESIGN.md §9.5). */
  lastActivityAt: text('last_activity_at'),
  /** Sheet notes are shared comments, shown after the reveal (DESIGN.md §11.4). */
  sharedComments: integer('shared_comments', { mode: 'boolean' }).notNull().default(false),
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

export const participants = sqliteTable(
  'participants',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    /** Lower-cased name for the case-insensitive uniqueness check. */
    displayNameKey: text('display_name_key').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    joinedAt: text('joined_at').notNull(),
    lastSeenAt: text('last_seen_at'),
    /** Removed tasters are not waited for; their submitted sheets still count. */
    removedAt: text('removed_at'),
  },
  (t) => [
    index('participants_room').on(t.roomId),
    // Names are unique among active participants; a removed taster's name can be reused.
    uniqueIndex('participants_room_name')
      .on(t.roomId, t.displayNameKey)
      .where(sql`${t.removedAt} IS NULL`),
  ],
);

export type ParticipantRow = typeof participants.$inferSelect;

/** The tasting of one beer (DESIGN.md §4). Created lazily when opened. */
export const rounds = sqliteTable(
  'rounds',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    beerId: text('beer_id')
      .notNull()
      .references(() => beers.id, { onDelete: 'cascade' }),
    index: integer('index').notNull(),
    status: text('status', { enum: ROUND_STATUSES }).notNull(),
    openedAt: text('opened_at').notNull(),
    revealedAt: text('revealed_at'),
    reopenedCount: integer('reopened_count').notNull().default(0),
  },
  (t) => [uniqueIndex('rounds_room_index').on(t.roomId, t.index)],
);

export const scoreSheets = sqliteTable(
  'score_sheets',
  {
    id: text('id').primaryKey(),
    roundId: text('round_id')
      .notNull()
      .references(() => rounds.id, { onDelete: 'cascade' }),
    participantId: text('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    /** Visible only to its author (DESIGN.md §7.2). */
    note: text('note'),
    submittedAt: text('submitted_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('score_sheets_round_participant').on(t.roundId, t.participantId)],
);

export const scores = sqliteTable(
  'scores',
  {
    sheetId: text('sheet_id')
      .notNull()
      .references(() => scoreSheets.id, { onDelete: 'cascade' }),
    criterionId: text('criterion_id')
      .notNull()
      .references(() => criteria.id, { onDelete: 'cascade' }),
    value: real('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.sheetId, t.criterionId] })],
);

export type RoundRow = typeof rounds.$inferSelect;
export type ScoreSheetRow = typeof scoreSheets.$inferSelect;

/** Phones paired with host control (DESIGN.md §3.5). */
export const hostRemotes = sqliteTable(
  'host_remotes',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    /** Rough device hint from the User-Agent, e.g. "iPhone". */
    label: text('label').notNull(),
    createdAt: text('created_at').notNull(),
    lastSeenAt: text('last_seen_at'),
    revokedAt: text('revoked_at'),
  },
  (t) => [index('host_remotes_room').on(t.roomId)],
);

/** Single-use, 2-minute codes for pairing a remote or re-linking a taster (DESIGN.md §9.2). */
export const pairingCodes = sqliteTable(
  'pairing_codes',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    purpose: text('purpose', { enum: ['HOST_REMOTE', 'RELINK'] }).notNull(),
    participantId: text('participant_id').references(() => participants.id, {
      onDelete: 'cascade',
    }),
    codeHash: text('code_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
  },
  (t) => [index('pairing_codes_room').on(t.roomId)],
);

export type HostRemoteRow = typeof hostRemotes.$inferSelect;
export type PairingCodeRow = typeof pairingCodes.$inferSelect;

/** Cached beer catalog from Vínbúðin (DESIGN.md §6.3). Not room data. */
export const catalogBeers = sqliteTable(
  'catalog_beers',
  {
    source: text('source', { enum: BEER_SOURCES }).notNull(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    brewery: text('brewery'),
    styleCode: text('style_code'),
    style: text('style'),
    abv: real('abv'),
    volumeMl: integer('volume_ml'),
    country: text('country'),
    description: text('description'),
    imageUrl: text('image_url'),
    priceIsk: integer('price_isk'),
    /** Normalised name + producer for accent-insensitive search. */
    searchText: text('search_text').notNull(),
    available: integer('available', { mode: 'boolean' }).notNull().default(true),
    syncedAt: text('synced_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.externalId] })],
);

export type CatalogBeerRow = typeof catalogBeers.$inferSelect;
