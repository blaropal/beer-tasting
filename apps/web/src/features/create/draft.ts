import { z } from 'zod';
import {
  BEER_SOURCES,
  beerInputSchema,
  createRoomInputSchema,
  criteriaInputSchema,
  DEFAULT_TEMPLATE,
  distributeEvenly,
  MAX_CRITERIA,
  orderModeSchema,
  roomPasswordSchema,
  roomThemeSchema,
  type BeerView,
  type CatalogBeer,
  type CreateRoomInput,
  type HostSnapshot,
  type TemplateCriterionKey,
  type UpdateRoomInput,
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
  // Kept so editing a catalog beer (milestone 8) doesn't lose where it came from.
  source: z.enum(BEER_SOURCES).default('MANUAL'),
  externalId: z.string().default(''),
  imageUrl: z.string().default(''),
  ibu: z.string().default(''),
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
  // Drafts saved before the theme existed load as the standard look.
  theme: roomThemeSchema.default('STANDARD'),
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
  source: 'MANUAL',
  externalId: '',
  imageUrl: '',
  ibu: '',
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
    theme: 'STANDARD',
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
    source: beer.source,
    externalId: beer.externalId || null,
    name: beer.name,
    brewery: beer.brewery,
    style: beer.style,
    abv: parseDecimal(beer.abv),
    volumeMl: parseWholeNumber(beer.volumeMl),
    country: beer.country,
    ibu: parseWholeNumber(beer.ibu),
    description: beer.description,
    imageUrl: beer.imageUrl || null,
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
    theme: draft.theme,
  };
}

export function parseDraft(draft: CreateDraft): CreateRoomInput | null {
  const result = createRoomInputSchema.safeParse(toCreateRoomInput(draft));
  return result.success ? result.data : null;
}

/** Placeholder that satisfies the password rule when editing without a new password. */
const KEEP_PASSWORD = '••••';

/**
 * For "Edit setup": every list is sent in full; the password only when the
 * host typed a new one (an empty field keeps the current one).
 */
export function parseDraftUpdate(draft: CreateDraft): UpdateRoomInput | null {
  const input = parseDraft({ ...draft, password: draft.password || KEEP_PASSWORD });
  if (!input) return null;
  const { password, ...rest } = input;
  return draft.password ? { ...rest, password } : rest;
}

const fromNumber = (n: number | null) => (n === null ? '' : String(n));

/** A catalog search result as a lineup entry; its fields stay editable. */
export function catalogToDraft(beer: CatalogBeer): DraftBeer {
  return {
    key: newKey(),
    name: beer.name,
    brewery: beer.brewery ?? '',
    style: beer.style ?? '',
    abv: beer.abv === null ? '' : String(beer.abv),
    volumeMl: beer.volumeMl === null ? '' : String(beer.volumeMl),
    country: beer.country ?? '',
    description: beer.description ?? '',
    source: beer.source,
    externalId: beer.externalId,
    imageUrl: beer.imageUrl ?? '',
    ibu: '',
  };
}

export function beerViewToDraft(beer: BeerView): DraftBeer {
  return {
    key: beer.id,
    name: beer.name,
    brewery: beer.brewery ?? '',
    style: beer.style ?? '',
    abv: fromNumber(beer.abv),
    volumeMl: fromNumber(beer.volumeMl),
    country: beer.country ?? '',
    description: beer.description ?? '',
    source: beer.source,
    externalId: beer.externalId ?? '',
    imageUrl: beer.imageUrl ?? '',
    ibu: fromNumber(beer.ibu),
  };
}

/** The current setup as a draft; the password field starts empty (= keep). */
export function snapshotToDraft(snapshot: HostSnapshot): CreateDraft {
  return {
    name: snapshot.room.name,
    password: '',
    orderMode: snapshot.room.orderMode,
    theme: snapshot.room.theme,
    beers: snapshot.beers.map(beerViewToDraft),
    criteria: snapshot.criteria.map((c) => ({ key: c.id, name: c.name, weight: String(c.weight) })),
  };
}

// --- Per-step validity ----------------------------------------------------------

export type WizardMode = 'create' | 'edit';

export function stepIsValid(step: Step, draft: CreateDraft, mode: WizardMode = 'create'): boolean {
  switch (step) {
    case 'details':
      return (
        createRoomInputSchema.shape.name.safeParse(draft.name).success &&
        ((mode === 'edit' && draft.password === '') ||
          roomPasswordSchema.safeParse(draft.password).success)
      );
    case 'beers':
      return draft.beers.length > 0 && draft.beers.every(beerIsValid);
    case 'scoring':
      return criteriaInputSchema.safeParse(toCriteriaInput(draft.criteria)).success;
    case 'order':
      return mode === 'edit' ? parseDraftUpdate(draft) !== null : parseDraft(draft) !== null;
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
