import { z } from 'zod';
import type { ErrorCode } from './errors.ts';
import { awardSchema, personalStatsSchema } from './awards.ts';
import { roomStatusSchema } from './room.ts';
import { ROUND_STATUSES } from './stateMachine.ts';
import { beerSourceSchema, orderModeSchema } from './schemas.ts';

/**
 * REST response shapes (DESIGN.md §10.1). Shared so the client can parse
 * responses with the same schemas the server is typed against.
 */

/** Header carrying the creator passcode on `POST /rooms` (DESIGN.md §9.1). */
export const CREATOR_PASSCODE_HEADER = 'x-creator-passcode';

export const roundStatusSchema = z.enum(ROUND_STATUSES);

export const creatorInfoSchema = z.object({ passcodeRequired: z.boolean() });
export type CreatorInfo = z.infer<typeof creatorInfoSchema>;

export const verifyPasscodeInputSchema = z.object({ passcode: z.string().min(1).max(200) });

export const createRoomResponseSchema = z.object({
  code: z.string(),
  hostToken: z.string(),
});
export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;

export const criterionViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  weight: z.number(),
  position: z.number(),
});
export type CriterionView = z.infer<typeof criterionViewSchema>;

export const beerViewSchema = z.object({
  id: z.string(),
  source: beerSourceSchema,
  externalId: z.string().nullable(),
  name: z.string(),
  brewery: z.string().nullable(),
  style: z.string().nullable(),
  abv: z.number().nullable(),
  volumeMl: z.number().nullable(),
  country: z.string().nullable(),
  ibu: z.number().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  configPosition: z.number(),
  tastingPosition: z.number().nullable(),
  skipped: z.boolean(),
});
export type BeerView = z.infer<typeof beerViewSchema>;

export const roomInfoSchema = z.object({
  code: z.string(),
  name: z.string(),
  status: roomStatusSchema,
  orderMode: orderModeSchema,
  createdAt: z.string(),
  /**
   * True for rooms created since milestone 14: a taster's comment is shown
   * to the group after the reveal. Older rooms keep their notes private.
   */
  sharedComments: z.boolean(),
});
export type RoomInfo = z.infer<typeof roomInfoSchema>;

export const participantViewSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  online: z.boolean(),
  removed: z.boolean(),
  joinedAt: z.string(),
});
export type ParticipantView = z.infer<typeof participantViewSchema>;

/** criterionId → value. */
const scoreMapSchema = z.record(z.string(), z.number());
/** criterionId → average, null when nobody scored. */
const averagesSchema = z.record(z.string(), z.number().nullable());

/** Group result of a revealed round, as every viewer may see it. */
export const roundResultSchema = z.object({
  /** Mean of the weighted totals (unrounded); null if nobody scored. */
  score: z.number().nullable(),
  criterionAverages: averagesSchema,
  sheetCount: z.number(),
});
export type RoundResult = z.infer<typeof roundResultSchema>;

/**
 * One taster's sheet as the group sees it after the reveal. `comment` is the
 * taster's shared comment; always null in rooms with private notes.
 */
export const sheetViewSchema = z.object({
  participantId: z.string(),
  scores: scoreMapSchema,
  total: z.number(),
  comment: z.string().nullable(),
});
export type SheetView = z.infer<typeof sheetViewSchema>;

export const progressSchema = z.object({
  /** 1-based position of the current beer among the beers actually tasted. */
  position: z.number(),
  total: z.number(),
});
export type Progress = z.infer<typeof progressSchema>;

export const hostRoundSchema = z.object({
  index: z.number(),
  status: roundStatusSchema,
  beerId: z.string(),
  /** Participants with a sheet in (removed ones included). Never values before the reveal. */
  submittedBy: z.array(z.string()),
  /** True when the host reopened this round and it is open again. */
  reopened: z.boolean(),
  result: roundResultSchema.extend({ sheets: z.array(sheetViewSchema) }).nullable(),
});
export type HostRound = z.infer<typeof hostRoundSchema>;

export const hostTastingSchema = z.object({
  round: hostRoundSchema.nullable(),
  progress: progressSchema.nullable(),
  /** "Next up" (DESIGN.md §3.3). */
  nextUpBeerId: z.string().nullable(),
  remainingCount: z.number(),
  allSubmitted: z.boolean(),
  canRevealFinal: z.boolean(),
});
export type HostTasting = z.infer<typeof hostTastingSchema>;

/** One beer in the final ranking (DESIGN.md §3.4, §5.2). Skipped beers are not listed. */
export const rankingEntrySchema = z.object({
  beerId: z.string(),
  name: z.string(),
  brewery: z.string().nullable(),
  /** Standard competition rank (1, 2, 2, 4); null when nobody scored. */
  rank: z.number().nullable(),
  score: z.number().nullable(),
  criterionAverages: averagesSchema,
  sheetCount: z.number(),
});
export type RankingEntry = z.infer<typeof rankingEntrySchema>;

/**
 * Full results: ranking plus every taster's sheet per beer (no notes), and
 * every award that qualified, in priority order (DESIGN.md §5.4).
 */
export const finalResultsSchema = z.object({
  ranking: z.array(rankingEntrySchema),
  sheets: z.array(z.object({ beerId: z.string(), sheets: z.array(sheetViewSchema) })),
  awards: z.array(awardSchema),
});
export type FinalResults = z.infer<typeof finalResultsSchema>;

/**
 * What the host sees (DESIGN.md §7.2): everything except tasting notes.
 * Individual scores of an open round are reduced to "submitted".
 */
export const hostSnapshotSchema = z.object({
  role: z.literal('host'),
  room: roomInfoSchema,
  criteria: z.array(criterionViewSchema),
  /** Configured order in LOBBY; tasting order once started. */
  beers: z.array(beerViewSchema),
  /** In join order, removed ones included (flagged). */
  participants: z.array(participantViewSchema),
  /** Null in LOBBY. */
  tasting: hostTastingSchema.nullable(),
  /** Only once FINISHED. */
  results: finalResultsSchema.nullable(),
  /** Paired host remotes that have not been revoked (DESIGN.md §3.5). */
  remotes: z.array(
    z.object({ id: z.string(), label: z.string(), createdAt: z.string(), online: z.boolean() }),
  ),
});
export type HostSnapshot = z.infer<typeof hostSnapshotSchema>;

export const mySheetSchema = z.object({
  scores: scoreMapSchema,
  note: z.string().nullable(),
  /** This taster's weighted total. */
  total: z.number(),
});
export type MySheet = z.infer<typeof mySheetSchema>;

export const tasterRoundSchema = z.object({
  index: z.number(),
  status: roundStatusSchema,
  beer: beerViewSchema,
  reopened: z.boolean(),
  mySheet: mySheetSchema.nullable(),
  /** Group aggregates only, once revealed. */
  result: roundResultSchema.nullable(),
});
export type TasterRound = z.infer<typeof tasterRoundSchema>;

/**
 * What a taster's phone sees (DESIGN.md §7.2). Never contains other
 * tasters' scores or notes, nor upcoming beers.
 */
export const tasterSnapshotSchema = z.object({
  role: z.literal('taster'),
  room: roomInfoSchema,
  me: z.object({ id: z.string(), displayName: z.string(), removed: z.boolean() }),
  criteria: z.array(criterionViewSchema),
  round: tasterRoundSchema.nullable(),
  progress: progressSchema.nullable(),
  /** Only once FINISHED: group ranking (scores only) and this taster's own sheets. */
  final: z
    .object({
      ranking: z.array(rankingEntrySchema.omit({ criterionAverages: true })),
      mine: z.array(
        z.object({
          beerId: z.string(),
          scores: scoreMapSchema,
          total: z.number(),
          note: z.string().nullable(),
        }),
      ),
      awards: z.array(awardSchema),
      personal: personalStatsSchema,
    })
    .nullable(),
});
export type TasterSnapshot = z.infer<typeof tasterSnapshotSchema>;

/** Read-only results of a finished room (DESIGN.md §3.4): `POST /rooms/:code/results`. */
export const resultsSnapshotSchema = z.object({
  role: z.literal('results'),
  room: roomInfoSchema,
  criteria: z.array(criterionViewSchema),
  participants: z.array(z.object({ id: z.string(), displayName: z.string() })),
  results: finalResultsSchema,
});
export type ResultsSnapshot = z.infer<typeof resultsSnapshotSchema>;

export const resultsInputSchema = z.object({ password: z.string().min(1).max(200) });

/** The `snapshot` socket event payload (DESIGN.md §10.2). */
export const snapshotEventSchema = z.discriminatedUnion('role', [
  hostSnapshotSchema,
  tasterSnapshotSchema,
]);
export type SnapshotEvent = z.infer<typeof snapshotEventSchema>;

export const joinResponseSchema = z.object({
  participantId: z.string(),
  participantToken: z.string(),
  room: z.object({ name: z.string(), status: roomStatusSchema }),
});
export type JoinResponse = z.infer<typeof joinResponseSchema>;

/** Socket.IO handshake `auth` (DESIGN.md §10.2). */
export const socketAuthSchema = z.object({
  code: z.string(),
  tokens: z.object({
    host: z.string().optional(),
    remote: z.string().optional(),
    participant: z.string().optional(),
  }),
});
export type SocketAuth = z.infer<typeof socketAuthSchema>;

/** Acknowledgement for every socket command; `data` carries a command's result, if any. */
export type CommandAck =
  { ok: true; data?: unknown } | { ok: false; error: { code: ErrorCode; message: string } };

/** `host:createPairingCode` ack data. The code goes into a `/pair#c=…` QR link. */
export const pairingCodeResultSchema = z.object({ code: z.string(), expiresAt: z.string() });
export type PairingCodeResult = z.infer<typeof pairingCodeResultSchema>;

/** Body of `POST /pair`. */
export const pairInputSchema = z.object({ code: z.string().min(1).max(200) });

const pairedRoomSchema = z.object({ name: z.string(), status: roomStatusSchema });
export const pairResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('HOST_REMOTE'),
    roomCode: z.string(),
    remoteToken: z.string(),
    room: pairedRoomSchema,
  }),
  z.object({
    kind: z.literal('RELINK'),
    roomCode: z.string(),
    participantId: z.string(),
    participantToken: z.string(),
    room: pairedRoomSchema,
  }),
]);
export type PairResponse = z.infer<typeof pairResponseSchema>;

/** Sent before the server drops a socket whose credential no longer works (DESIGN.md §10.2). */
export const credentialRevokedSchema = z.object({ kind: z.enum(['remote', 'participant']) });
export type CredentialRevoked = z.infer<typeof credentialRevokedSchema>;

/** Body of `POST /rooms/status`: one stored token per room (DESIGN.md §3.6). */
export const MAX_STATUS_ROOMS = 50;
export const roomStatusInputSchema = z.object({
  rooms: z
    .array(z.object({ code: z.string().min(1).max(12), token: z.string().min(1).max(200) }))
    .max(MAX_STATUS_ROOMS),
});
export type RoomStatusInput = z.infer<typeof roomStatusInputSchema>;

/** `GONE`: deleted, cancelled, or the token no longer belongs to the room. */
export const roomStatusResponseSchema = z.object({
  rooms: z.array(
    z.object({ code: z.string(), status: z.union([roomStatusSchema, z.literal('GONE')]) }),
  ),
});
export type RoomStatusResponse = z.infer<typeof roomStatusResponseSchema>;

/** A beer from the cached catalog (DESIGN.md §6), as offered when building a lineup. */
export const catalogBeerSchema = z.object({
  source: z.literal('VINBUDIN'),
  externalId: z.string(),
  name: z.string(),
  brewery: z.string().nullable(),
  style: z.string().nullable(),
  abv: z.number().nullable(),
  volumeMl: z.number().nullable(),
  country: z.string().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  /** False once the product disappeared from the latest sync. */
  available: z.boolean(),
});
export type CatalogBeer = z.infer<typeof catalogBeerSchema>;

export const CATALOG_QUERY_MIN = 2;
export const CATALOG_QUERY_MAX = 60;
export const CATALOG_RESULTS_MAX = 20;

/** `GET /catalog/search?q=` response. `syncedAt` null = no catalog (search unavailable). */
export const catalogSearchResponseSchema = z.object({
  beers: z.array(catalogBeerSchema),
  syncedAt: z.string().nullable(),
});
export type CatalogSearchResponse = z.infer<typeof catalogSearchResponseSchema>;
