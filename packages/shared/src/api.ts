import { z } from 'zod';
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

/**
 * What the host sees (DESIGN.md §7.2). Milestone 3 covers the room setup;
 * participants, rounds and scores are added as those features land.
 */
export const hostSnapshotSchema = z.object({
  role: z.literal('host'),
  room: roomInfoSchema,
  criteria: z.array(criterionViewSchema),
  /** Configured order in LOBBY; tasting order once started. */
  beers: z.array(beerViewSchema),
});
export type HostSnapshot = z.infer<typeof hostSnapshotSchema>;
