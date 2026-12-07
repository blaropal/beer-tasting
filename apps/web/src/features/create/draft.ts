import { z } from 'zod';
import {
  beerInputSchema,
  createRoomInputSchema,
  criteriaInputSchema,
  DEFAULT_TEMPLATE,
  distributeEvenly,
  MAX_CRITERIA,
  orderModeSchema,
  roomPasswordSchema,
  type CreateRoomInput,
  type TemplateCriterionKey,
} from '@beer/shared';
import { loadJson, saveJson } from '../../lib/storage.ts';

/**
 * The create wizard's working state. Inputs are kept as strings (what the
 * user typed) and converted to a CreateRoomInput at the end. Persisted per
 * device so a refresh doesn't lose a half-built lineup.
 */

const draftBeerSchema = z.object({
  key: z.string(),
  name: z.string(),
  brewery: z.string(),
  style: z.string(),
  abv: z.string(),
  volumeMl: z.string(),
  country: z.string(),
  description: z.string(),
});
export type DraftBeer = z.infer<typeof draftBeerSchema>;

const draftCriterionSchema = z.object({ key: z.string(), name: z.string(), weight: z.string() });
export type DraftCriterion = z.infer<typeof draftCriterionSchema>;

const draftSchema = z.object({
  name: z.string(),
  password: z.string(),
  beers: z.array(draftBeerSchema),
  criteria: z.array(draftCriterionSchema),
  orderMode: orderModeSchema,
});
export type CreateDraft = z.infer<typeof draftSchema>;

export const STEPS = ['details', 'beers', 'scoring', 'order'] as const;
export type Step = (typeof STEPS)[number];

export function newKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

export const emptyBeer = (): DraftBeer => ({
  key: newKey(),
  name: '',
  brewery: '',
  style: '',
  abv: '',
  volumeMl: '',
  country: '',
  description: '',
});

export function templateCriteria(name: (key: TemplateCriterionKey) => string): DraftCriterion[] {
  return DEFAULT_TEMPLATE.map((c) => ({
    key: newKey(),
    name: name(c.key),
    weight: String(c.weight),
  }));
}

export function emptyDraft(templateName: (key: TemplateCriterionKey) => string): CreateDraft {
  return {
    name: '',
    password: '',
    beers: [],
    criteria: templateCriteria(templateName),
    orderMode: 'MANUAL',
  };
}

export function withEvenWeights(criteria: DraftCriterion[]): DraftCriterion[] {
  if (criteria.length === 0) return criteria;
  const weights = distributeEvenly(Math.min(criteria.length, MAX_CRITERIA));
  return criteria.map((c, i) => ({ ...c, weight: String(weights[i] ?? 0) }));
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

// --- Parsing typed values -------------------------------------------------------

/** "5,9" and "5.9" both mean 5.9. Empty → null; garbage → NaN. */
export function parseDecimal(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  if (trimmed === '') return null;
  return /^\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : NaN;
}

export function parseWholeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

/** Sum of the weights that parse; used for the live "95 / 100%" line. */
export function weightTotal(criteria: readonly DraftCriterion[]): number {
  return criteria.reduce((sum, c) => {
    const w = parseWholeNumber(c.weight);
    return sum + (w !== null && Number.isFinite(w) ? w : 0);
  }, 0);
}

export function toBeerInput(beer: DraftBeer) {
  return {
    source: 'MANUAL' as const,
    externalId: null,
    name: beer.name,
    brewery: beer.brewery,
    style: beer.style,
    abv: parseDecimal(beer.abv),
    volumeMl: parseWholeNumber(beer.volumeMl),
    country: beer.country,
    ibu: null,
    description: beer.description,
    imageUrl: null,
  };
}

export function beerIsValid(beer: DraftBeer): boolean {
  return beerInputSchema.safeParse(toBeerInput(beer)).success;
}

function toCriteriaInput(criteria: readonly DraftCriterion[]) {
  return criteria.map((c) => ({ name: c.name, weight: parseWholeNumber(c.weight) ?? NaN }));
}

export function toCreateRoomInput(draft: CreateDraft): unknown {
  return {
    name: draft.name,
    password: draft.password,
    beers: draft.beers.map(toBeerInput),
    criteria: toCriteriaInput(draft.criteria),
    orderMode: draft.orderMode,
  };
}

export function parseDraft(draft: CreateDraft): CreateRoomInput | null {
  const result = createRoomInputSchema.safeParse(toCreateRoomInput(draft));
  return result.success ? result.data : null;
}

// --- Per-step validity ----------------------------------------------------------

export function stepIsValid(step: Step, draft: CreateDraft): boolean {
  switch (step) {
    case 'details':
      return (
        createRoomInputSchema.shape.name.safeParse(draft.name).success &&
        roomPasswordSchema.safeParse(draft.password).success
      );
    case 'beers':
      return draft.beers.length > 0 && draft.beers.every(beerIsValid);
    case 'scoring':
      return criteriaInputSchema.safeParse(toCriteriaInput(draft.criteria)).success;
    case 'order':
      return parseDraft(draft) !== null;
  }
}

/** Shared-schema issue messages for the criteria list (e.g. WEIGHTS_MUST_SUM_TO_100). */
export function criteriaIssues(criteria: readonly DraftCriterion[]): string[] {
  const result = criteriaInputSchema.safeParse(toCriteriaInput(criteria));
  if (result.success) return [];
  return [...new Set(result.error.issues.map((i) => i.message))];
}

// --- Persistence ----------------------------------------------------------------

const DRAFT_SLOT = 'create-draft';

export function loadDraft(): CreateDraft | null {
  return loadJson(DRAFT_SLOT, draftSchema);
}

export function saveDraft(draft: CreateDraft | null): void {
  saveJson(DRAFT_SLOT, draft);
}
