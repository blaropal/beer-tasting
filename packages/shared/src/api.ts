import { z } from 'zod';
import type { ErrorCode } from './errors.ts';
import { roomStatusSchema } from './room.ts';
import { beerSourceSchema, orderModeSchema } from './schemas.ts';

/**
 * REST response shapes (DESIGN.md §10.1). Shared so the client can parse
 * responses with the same schemas the server is typed against.
 */

/** Header carrying the creator passcode on `POST /rooms` (DESIGN.md §9.1). */
export const CREATOR_PASSCODE_HEADER = 'x-creator-passcode';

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

/**
 * What the host sees (DESIGN.md §7.2). Room setup and participants;
 * rounds, scores and results are added as those features land.
 */
export const hostSnapshotSchema = z.object({
  role: z.literal('host'),
  room: roomInfoSchema,
  criteria: z.array(criterionViewSchema),
  /** Configured order in LOBBY; tasting order once started. */
  beers: z.array(beerViewSchema),
  /** In join order, removed ones included (flagged). */
  participants: z.array(participantViewSchema),
});
export type HostSnapshot = z.infer<typeof hostSnapshotSchema>;

/**
 * What a taster's phone sees (DESIGN.md §7.2). Never contains other
 * tasters' scores or notes, nor upcoming beers.
 */
export const tasterSnapshotSchema = z.object({
  role: z.literal('taster'),
  room: roomInfoSchema,
  me: z.object({ id: z.string(), displayName: z.string(), removed: z.boolean() }),
  criteria: z.array(criterionViewSchema),
});
export type TasterSnapshot = z.infer<typeof tasterSnapshotSchema>;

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
    participant: z.string().optional(),
  }),
});
export type SocketAuth = z.infer<typeof socketAuthSchema>;

/** Acknowledgement for every socket command. */
export type CommandAck = { ok: true } | { ok: false; error: { code: ErrorCode; message: string } };
