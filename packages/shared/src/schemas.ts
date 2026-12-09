import { z } from 'zod';
import {
  CRITERION_NAME_MAX,
  isValidScore,
  MAX_CRITERIA,
  MIN_CRITERIA,
  sumWeights,
  WEIGHT_MAX,
  WEIGHT_MIN,
  WEIGHT_TOTAL,
} from './scoring.ts';

/**
 * Input validation shared by client forms and server endpoints (DESIGN.md §5.1,
 * §6.3, §9.3). Custom issue messages are stable codes (UPPER_SNAKE) so the
 * client can translate them.
 */
export const VALIDATION_CODES = {
  weightsMustSumTo100: 'WEIGHTS_MUST_SUM_TO_100',
  duplicateCriterionName: 'DUPLICATE_CRITERION_NAME',
  duplicateCatalogBeer: 'DUPLICATE_CATALOG_BEER',
  invalidScore: 'INVALID_SCORE',
  missingScore: 'MISSING_SCORE',
  unknownCriterion: 'UNKNOWN_CRITERION',
} as const;

export const ROOM_NAME_MAX = 60;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 100;
export const MIN_BEERS = 1;
export const MAX_BEERS = 30;
export const DISPLAY_NAME_MAX = 24;
/** Shared comments are one-liners for the big screen (DESIGN.md §11.4). */
export const COMMENT_MAX = 80;
export const MAX_PARTICIPANTS = 50;

const trimmed = (max: number) => z.string().trim().min(1).max(max);
/** Optional text field: empty or whitespace-only becomes null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

// --- Criteria ----------------------------------------------------------------

export const criterionInputSchema = z.object({
  name: trimmed(CRITERION_NAME_MAX),
  weight: z.number().int().min(WEIGHT_MIN).max(WEIGHT_MAX),
});
export type CriterionInput = z.infer<typeof criterionInputSchema>;

export const criteriaInputSchema = z
  .array(criterionInputSchema)
  .min(MIN_CRITERIA)
  .max(MAX_CRITERIA)
  .superRefine((criteria, ctx) => {
    if (sumWeights(criteria.map((c) => c.weight)) !== WEIGHT_TOTAL) {
      ctx.addIssue({ code: 'custom', message: VALIDATION_CODES.weightsMustSumTo100 });
    }
    const seen = new Set<string>();
    criteria.forEach((c, i) => {
      const key = c.name.toLocaleLowerCase('is');
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_CODES.duplicateCriterionName,
          path: [i, 'name'],
        });
      }
      seen.add(key);
    });
  });

// --- Beers -------------------------------------------------------------------

export const BEER_SOURCES = ['VINBUDIN', 'MANUAL'] as const;
export const beerSourceSchema = z.enum(BEER_SOURCES);
export type BeerSource = z.infer<typeof beerSourceSchema>;

export const beerInputSchema = z
  .object({
    source: beerSourceSchema,
    externalId: optionalText(40),
    name: trimmed(120),
    brewery: optionalText(120),
    style: optionalText(80),
    abv: z
      .number()
      .min(0)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
    volumeMl: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .nullish()
      .transform((v) => v ?? null),
    country: optionalText(60),
    ibu: z
      .number()
      .int()
      .min(0)
      .max(300)
      .nullish()
      .transform((v) => v ?? null),
    description: optionalText(2000),
    imageUrl: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullish()
      .transform((v) => v ?? null),
  })
  .refine((b) => b.source === 'MANUAL' || b.externalId !== null, {
    message: 'externalId is required for catalog beers',
    path: ['externalId'],
  });
export type BeerInput = z.infer<typeof beerInputSchema>;

export const beersInputSchema = z
  .array(beerInputSchema)
  .min(MIN_BEERS)
  .max(MAX_BEERS)
  .superRefine((beers, ctx) => {
    const seen = new Set<string>();
    beers.forEach((b, i) => {
      if (b.source === 'MANUAL' || b.externalId === null) return;
      const key = `${b.source}:${b.externalId}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: VALIDATION_CODES.duplicateCatalogBeer,
          path: [i, 'externalId'],
        });
      }
      seen.add(key);
    });
  });

// --- Rooms -------------------------------------------------------------------

export const ORDER_MODES = ['MANUAL', 'RANDOM'] as const;
export const orderModeSchema = z.enum(ORDER_MODES);
export type OrderMode = z.infer<typeof orderModeSchema>;

/** Look of every screen in the room (DESIGN.md §11.7). */
export const ROOM_THEMES = ['STANDARD', 'CHRISTMAS'] as const;
export const roomThemeSchema = z.enum(ROOM_THEMES);
export type RoomTheme = z.infer<typeof roomThemeSchema>;

export const roomPasswordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

/** Body of `POST /rooms` (DESIGN.md §3.1). Beers are in the configured order. */
export const createRoomInputSchema = z.object({
  name: trimmed(ROOM_NAME_MAX),
  password: roomPasswordSchema,
  beers: beersInputSchema,
  criteria: criteriaInputSchema,
  orderMode: orderModeSchema,
  theme: roomThemeSchema,
});
export type CreateRoomInput = z.infer<typeof createRoomInputSchema>;

/** Body of `PATCH /rooms/:code` (LOBBY only). Lists are replaced wholesale. */
export const updateRoomInputSchema = createRoomInputSchema.partial();
export type UpdateRoomInput = z.infer<typeof updateRoomInputSchema>;

// --- Joining -----------------------------------------------------------------

export const displayNameSchema = trimmed(DISPLAY_NAME_MAX);

export const joinInputSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX),
  displayName: displayNameSchema,
});
export type JoinInput = z.infer<typeof joinInputSchema>;

// --- Score sheets ------------------------------------------------------------

export const scoreValueSchema = z.number().refine(isValidScore, {
  message: VALIDATION_CODES.invalidScore,
});

export const tastingNoteSchema = optionalText(COMMENT_MAX);

export const scoreSheetInputSchema = z.object({
  roundIndex: z.number().int().min(0),
  scores: z.record(z.string().min(1), scoreValueSchema),
  note: tastingNoteSchema.optional().transform((v) => v ?? null),
});
export type ScoreSheetInput = z.infer<typeof scoreSheetInputSchema>;

export type SheetIssue = {
  code:
    | typeof VALIDATION_CODES.missingScore
    | typeof VALIDATION_CODES.unknownCriterion
    | typeof VALIDATION_CODES.invalidScore;
  criterionId: string;
};

/**
 * Checks a sheet against the room's criteria: every criterion scored, no
 * unknown criteria, every value valid (DESIGN.md §5.1). Empty list = valid.
 */
export function validateSheetScores(
  scores: Readonly<Record<string, unknown>>,
  criterionIds: readonly string[],
): SheetIssue[] {
  const issues: SheetIssue[] = [];
  const known = new Set(criterionIds);
  for (const id of criterionIds) {
    if (!(id in scores)) issues.push({ code: VALIDATION_CODES.missingScore, criterionId: id });
    else if (!isValidScore(scores[id])) {
      issues.push({ code: VALIDATION_CODES.invalidScore, criterionId: id });
    }
  }
  for (const id of Object.keys(scores)) {
    if (!known.has(id)) issues.push({ code: VALIDATION_CODES.unknownCriterion, criterionId: id });
  }
  return issues;
}
