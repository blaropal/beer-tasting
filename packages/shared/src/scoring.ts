/**
 * Scoring rules and calculations (DESIGN.md §5).
 *
 * Scores are multiples of 0.5 and weights are integer percentages, so every
 * weighted total is an exact fraction: Σ(score × 2 × weight) / 200. We keep
 * numerators as integers and only divide at the edge, so ranking and tie
 * detection are exact and never suffer floating-point drift.
 */

export const SCORE_MIN = 1;
export const SCORE_MAX = 10;
export const SCORE_STEP = 0.5;

export const MIN_CRITERIA = 1;
export const MAX_CRITERIA = 10;
export const CRITERION_NAME_MAX = 40;
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 100;
export const WEIGHT_TOTAL = 100;

/**
 * Default scoring template (DESIGN.md §5.3). Names are translated by the
 * client (`create.template.<key>`); only weights live here.
 */
export const DEFAULT_TEMPLATE = [
  { key: 'appearance', weight: 10 },
  { key: 'aroma', weight: 25 },
  { key: 'taste', weight: 40 },
  { key: 'mouthfeel', weight: 10 },
  { key: 'overall', weight: 15 },
] as const;
export type TemplateCriterionKey = (typeof DEFAULT_TEMPLATE)[number]['key'];

/** 1 / SCORE_STEP: scores × this are always integers. */
const STEPS_PER_POINT = 2;
/** Denominator of a single weighted total: STEPS_PER_POINT × WEIGHT_TOTAL. */
const TOTAL_DENOMINATOR = STEPS_PER_POINT * WEIGHT_TOTAL;

export function isValidScore(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= SCORE_MIN &&
    value <= SCORE_MAX &&
    Number.isInteger(value * STEPS_PER_POINT)
  );
}

/** Splits 100 evenly; the remainder goes to the first criteria (3 → 34/33/33). */
export function distributeEvenly(count: number): number[] {
  if (!Number.isInteger(count) || count < MIN_CRITERIA || count > MAX_CRITERIA) {
    throw new RangeError(`count must be an integer from ${MIN_CRITERIA} to ${MAX_CRITERIA}`);
  }
  const base = Math.floor(WEIGHT_TOTAL / count);
  const remainder = WEIGHT_TOTAL - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function sumWeights(weights: readonly number[]): number {
  return weights.reduce((sum, w) => sum + w, 0);
}

// --- Exact fractions ---------------------------------------------------------

/** A non-negative fraction with integer parts. `den` is always > 0. */
export type Fraction = { num: number; den: number };

export function toNumber(f: Fraction): number {
  return f.num / f.den;
}

/** Negative if a < b, 0 if equal, positive if a > b. Exact for safe integers. */
export function compareFractions(a: Fraction, b: Fraction): number {
  return a.num * b.den - b.num * a.den;
}

// --- Sheets and beers --------------------------------------------------------

export type WeightedCriterion = { id: string; weight: number };
export type ScoreMap = Readonly<Record<string, number>>;
export type ScoredSheet = { participantId: string; scores: ScoreMap };

function scoreOf(scores: ScoreMap, criterionId: string): number {
  const value = scores[criterionId];
  if (!isValidScore(value)) {
    throw new RangeError(`missing or invalid score for criterion ${criterionId}`);
  }
  return value;
}

/** Integer numerator of a sheet's weighted total (denominator 200). Throws on incomplete sheets. */
function weightedNumerator(scores: ScoreMap, criteria: readonly WeightedCriterion[]): number {
  return criteria.reduce((sum, c) => sum + scoreOf(scores, c.id) * STEPS_PER_POINT * c.weight, 0);
}

/** One taster's score for a beer: Σ(score × weight / 100), on the 1–10 scale. */
export function weightedTotal(scores: ScoreMap, criteria: readonly WeightedCriterion[]): Fraction {
  return { num: weightedNumerator(scores, criteria), den: TOTAL_DENOMINATOR };
}

/** Mean of the sheets' weighted totals; null when nobody scored. */
export function beerScore(
  sheets: readonly ScoredSheet[],
  criteria: readonly WeightedCriterion[],
): Fraction | null {
  if (sheets.length === 0) return null;
  const num = sheets.reduce((sum, s) => sum + weightedNumerator(s.scores, criteria), 0);
  return { num, den: TOTAL_DENOMINATOR * sheets.length };
}

/** Mean score per criterion; null when nobody scored. */
export function criterionAverages(
  sheets: readonly ScoredSheet[],
  criteria: readonly WeightedCriterion[],
): Record<string, Fraction | null> {
  const result: Record<string, Fraction | null> = {};
  for (const c of criteria) {
    result[c.id] =
      sheets.length === 0
        ? null
        : {
            num: sheets.reduce((sum, s) => sum + scoreOf(s.scores, c.id) * STEPS_PER_POINT, 0),
            den: STEPS_PER_POINT * sheets.length,
          };
  }
  return result;
}

export type BeerResult = {
  beerId: string;
  score: Fraction | null;
  criterionAverages: Record<string, Fraction | null>;
  sheetCount: number;
  totals: { participantId: string; total: Fraction }[];
};

export function beerResult(
  beerId: string,
  sheets: readonly ScoredSheet[],
  criteria: readonly WeightedCriterion[],
): BeerResult {
  return {
    beerId,
    score: beerScore(sheets, criteria),
    criterionAverages: criterionAverages(sheets, criteria),
    sheetCount: sheets.length,
    totals: sheets.map((s) => ({
      participantId: s.participantId,
      total: weightedTotal(s.scores, criteria),
    })),
  };
}

// --- Ranking -----------------------------------------------------------------

export type Ranked<T> = T & { rank: number | null };

/**
 * Standard competition ranking (1, 2, 2, 4) by score, highest first, using
 * exact comparison. Beers without a score come last with rank null. Ties
 * keep their input order (DESIGN.md §5.2).
 */
export function rankByScore<T extends { score: Fraction | null }>(
  items: readonly T[],
): Ranked<T>[] {
  const scored = items.filter((i): i is T & { score: Fraction } => i.score !== null);
  const unscored = items.filter((i) => i.score === null);
  const sorted = [...scored].sort((a, b) => compareFractions(b.score, a.score));

  const ranked: Ranked<T>[] = [];
  sorted.forEach((item, i) => {
    const prev = sorted[i - 1];
    const tiedWithPrev = prev !== undefined && compareFractions(prev.score, item.score) === 0;
    const rank = tiedWithPrev ? (ranked[i - 1]?.rank ?? i + 1) : i + 1;
    ranked.push({ ...item, rank });
  });
  return [...ranked, ...unscored.map((item) => ({ ...item, rank: null }))];
}
