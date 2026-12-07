import { describe, expect, it } from 'vitest';
import {
  beerResult,
  beerScore,
  compareFractions,
  DEFAULT_TEMPLATE,
  criterionAverages,
  distributeEvenly,
  isValidScore,
  rankByScore,
  sumWeights,
  toNumber,
  weightedTotal,
  type Fraction,
  type ScoredSheet,
} from './scoring.ts';

// Default template from DESIGN.md §5.3.
const criteria = [
  { id: 'appearance', weight: 10 },
  { id: 'aroma', weight: 25 },
  { id: 'taste', weight: 40 },
  { id: 'mouthfeel', weight: 10 },
  { id: 'overall', weight: 15 },
];

function sheet(participantId: string, values: number[]): ScoredSheet {
  const scores: Record<string, number> = {};
  criteria.forEach((c, i) => {
    scores[c.id] = values[i] as number;
  });
  return { participantId, scores };
}

// The "Úlfur IPA" round from the mockups.
const ulfur = [
  sheet('jon', [8, 7.5, 8, 7, 8]),
  sheet('sigga', [7, 8, 8.5, 8, 8.5]),
  sheet('gunnar', [6.5, 7, 7.5, 7, 7]),
  sheet('helga', [9, 8.5, 9, 8.5, 9]),
  sheet('ari', [7.5, 6.5, 7, 7.5, 7]),
];

describe('isValidScore', () => {
  it.each([1, 1.5, 5, 9.5, 10])('accepts %s', (v) => {
    expect(isValidScore(v)).toBe(true);
  });

  it.each([0, 0.5, 10.5, 7.25, 7.3, NaN, Infinity, '7', null, undefined])('rejects %s', (v) => {
    expect(isValidScore(v)).toBe(false);
  });
});

describe('distributeEvenly', () => {
  it('gives the remainder to the first criteria', () => {
    expect(distributeEvenly(3)).toEqual([34, 33, 33]);
    expect(distributeEvenly(6)).toEqual([17, 17, 17, 17, 16, 16]);
    expect(distributeEvenly(1)).toEqual([100]);
  });

  it('always sums to 100', () => {
    for (let n = 1; n <= 10; n++) expect(sumWeights(distributeEvenly(n))).toBe(100);
  });

  it.each([0, 11, 2.5])('rejects %s criteria', (n) => {
    expect(() => distributeEvenly(n)).toThrow(RangeError);
  });
});

describe('weightedTotal', () => {
  it('matches the hand-calculated values from the mockups', () => {
    expect(toNumber(weightedTotal(ulfur[0]!.scores, criteria))).toBeCloseTo(7.775, 10);
    expect(toNumber(weightedTotal(ulfur[3]!.scores, criteria))).toBeCloseTo(8.825, 10);
  });

  it('equals the score when every criterion has the same score', () => {
    expect(toNumber(weightedTotal(sheet('x', [6.5, 6.5, 6.5, 6.5, 6.5]).scores, criteria))).toBe(
      6.5,
    );
  });

  it('throws on a missing or invalid score', () => {
    expect(() => weightedTotal({ appearance: 8 }, criteria)).toThrow(/aroma/);
    expect(() => weightedTotal(sheet('x', [8, 8, 8, 8, 8.25]).scores, criteria)).toThrow(/overall/);
  });

  it('ignores scores for criteria not in the scheme', () => {
    const scores = { ...sheet('x', [5, 5, 5, 5, 5]).scores, extra: 10 };
    expect(toNumber(weightedTotal(scores, criteria))).toBe(5);
  });
});

describe('beerScore', () => {
  it('is the mean of the weighted totals', () => {
    expect(toNumber(beerScore(ulfur, criteria)!)).toBeCloseTo(7.78, 10);
  });

  it('is null when nobody scored', () => {
    expect(beerScore([], criteria)).toBeNull();
  });
});

describe('criterionAverages', () => {
  it('averages each criterion', () => {
    const avg = criterionAverages(ulfur, criteria);
    expect(Object.fromEntries(Object.entries(avg).map(([k, v]) => [k, toNumber(v!)]))).toEqual({
      appearance: 7.6,
      aroma: 7.5,
      taste: 8,
      mouthfeel: 7.6,
      overall: 7.9,
    });
  });

  it('is null per criterion when nobody scored', () => {
    expect(criterionAverages([], criteria)).toEqual({
      appearance: null,
      aroma: null,
      taste: null,
      mouthfeel: null,
      overall: null,
    });
  });
});

describe('beerResult', () => {
  it('bundles score, averages, count and per-taster totals', () => {
    const result = beerResult('ulfur', ulfur, criteria);
    expect(result.beerId).toBe('ulfur');
    expect(result.sheetCount).toBe(5);
    expect(result.totals.map((t) => t.participantId)).toEqual([
      'jon',
      'sigga',
      'gunnar',
      'helga',
      'ari',
    ]);
    expect(toNumber(result.totals[1]!.total)).toBeCloseTo(8.175, 10);
  });
});

describe('compareFractions', () => {
  it('detects equality exactly across different denominators', () => {
    expect(compareFractions({ num: 1, den: 3 }, { num: 2, den: 6 })).toBe(0);
    expect(compareFractions({ num: 1, den: 3 }, { num: 1, den: 2 })).toBeLessThan(0);
  });
});

describe('rankByScore', () => {
  const f = (n: number, d = 1): Fraction => ({ num: n, den: d });

  it('ranks highest first', () => {
    const ranked = rankByScore([
      { id: 'a', score: f(6) },
      { id: 'b', score: f(8) },
      { id: 'c', score: f(7) },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['c', 2],
      ['a', 3],
    ]);
  });

  it('uses standard competition ranking for ties (1, 2, 2, 4)', () => {
    const ranked = rankByScore([
      { id: 'a', score: f(9) },
      { id: 'b', score: f(7) },
      { id: 'c', score: f(14, 2) }, // equal to 7, different denominator
      { id: 'd', score: f(5) },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('handles ties at the top', () => {
    const ranked = rankByScore([
      { id: 'a', score: f(8) },
      { id: 'b', score: f(8) },
      { id: 'c', score: f(7) },
    ]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3]);
  });

  it('separates scores that only differ beyond display rounding', () => {
    // 7.775 vs 7.7775 both display as "7.78" but must not tie.
    const ranked = rankByScore([
      { id: 'a', score: f(7775, 1000) },
      { id: 'b', score: f(77775, 10000) },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('puts unscored beers last with no rank', () => {
    const ranked = rankByScore([
      { id: 'none', score: null },
      { id: 'a', score: f(5) },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['a', 1],
      ['none', null],
    ]);
  });

  it('returns an empty list for no beers', () => {
    expect(rankByScore([])).toEqual([]);
  });
});

describe('DEFAULT_TEMPLATE', () => {
  it('sums to 100', () => {
    expect(sumWeights(DEFAULT_TEMPLATE.map((c) => c.weight))).toBe(100);
  });
});
