import { describe, expect, it } from 'vitest';
import {
  computeAwards,
  personalStats,
  selectAwards,
  styleFamily,
  type Award,
  type AwardsInput,
} from './awards.ts';

const beers = [
  { id: 'b1', name: 'Úlfur', style: 'IPA', abv: 5 },
  { id: 'b2', name: 'Bríó', style: 'New England IPA', abv: 6.5 },
  { id: 'b3', name: 'Lava', style: 'Imperial Stout', abv: 9.4 },
  { id: 'b4', name: 'Gull', style: 'Lager', abv: 4.5 },
];
const names = ['Anna', 'Bjarni', 'Cecilía', 'Davíð'];

/** `scores[beer][taster]`; null = not scored. Taster i submits after 30 + 20·i seconds. */
function tasting(scores: (number | null)[][], beerList = beers): AwardsInput {
  const tasters = names.slice(0, scores[0]!.length).map((name, i) => ({ id: `p${i}`, name }));
  return {
    beers: beerList.slice(0, scores.length),
    tasters,
    sheets: scores.flatMap((row, b) =>
      row.flatMap((total, i) =>
        total === null
          ? []
          : [
              {
                beerId: beerList[b]!.id,
                participantId: `p${i}`,
                total,
                secondsToSubmit: 30 + 20 * i + b,
              },
            ],
      ),
    ),
  };
}

// Anna loves everything (and IPA most), Bjarni is hard to please, Cecilía and
// Davíð sit in the middle; Davíð rises with ABV.
const party = tasting([
  [9, 4, 7, 6],
  [9, 5, 7, 7],
  [9, 5, 6, 8],
  [8, 4, 6, 5],
]);

const summary = (awards: Award[]) =>
  awards.map((a) => [a.kind, a.tasters.map((t) => t.name).join(' & ') || a.beer?.name || a.style]);

describe('styleFamily', () => {
  it('groups labels into families and keeps unknown ones as-is', () => {
    expect(styleFamily('New England IPA')).toBe('IPA');
    expect(styleFamily('Pale Ale')).toBe('IPA');
    expect(styleFamily('Porter')).toBe('STOUT_PORTER');
    expect(styleFamily('Dunkelweizen')).toBe('WHEAT');
    expect(styleFamily('Dark Lager')).toBe('DARK_LAGER');
    expect(styleFamily('Pilsner')).toBe('LAGER');
    expect(styleFamily('Tripel')).toBe('BELGIAN');
    expect(styleFamily('Gose')).toBe('SOUR');
    expect(styleFamily('Jólabjór')).toBe('Jólabjór');
    expect(styleFamily('  ')).toBeNull();
    expect(styleFamily(null)).toBeNull();
  });
});

describe('computeAwards', () => {
  it('finds every award that a lively tasting supports', () => {
    expect(summary(computeAwards(party))).toEqual([
      ['GROUP_FAVOURITE_STYLE', 'STOUT_PORTER'],
      ['MOST_GENEROUS', 'Anna'],
      ['TOUGHEST_CRITIC', 'Bjarni'],
      ['STYLE_FAN', 'Anna'],
      ['CONTRARIAN', 'Anna'],
      ['IN_TUNE', 'Cecilía'],
      ['FULL_RANGE', 'Davíð'],
      ['FENCE_SITTER', 'Anna'],
      ['TASTE_TWINS', 'Cecilía & Davíð'],
      ['POLAR_OPPOSITES', 'Anna & Bjarni'],
      ['LONE_CHAMPION', 'Anna'],
      ['LIKES_IT_STRONG', 'Davíð'],
      ['QUICK_DRAW', 'Anna'],
      ['MOST_DIVISIVE_BEER', 'Úlfur'],
      ['CONSENSUS_BEER', 'Bríó'],
    ]);
  });

  it('compares each taster with the others, not with a mean that includes them', () => {
    const awards = computeAwards(party);
    const generous = awards.find((a) => a.kind === 'MOST_GENEROUS')!;
    // Úlfur: 9 − mean(4, 7, 6) = 3.67; Bríó 2.67; Lava 2.67; Gull 3 → 2.92.
    expect(generous.value).toBeCloseTo(2.9167, 4);
    const champion = awards.find((a) => a.kind === 'LONE_CHAMPION')!;
    expect(champion).toMatchObject({ beer: { id: 'b1', name: 'Úlfur' }, value: 9 });
    expect(champion.detail).toBeCloseTo(17 / 3, 6);
    expect(awards.find((a) => a.kind === 'STYLE_FAN')).toMatchObject({ style: 'IPA' });
    expect(awards.find((a) => a.kind === 'QUICK_DRAW')!.value).toBe(31.5);
  });

  it("names the group's favourite style among at least three", () => {
    const favourite = computeAwards(party).find((a) => a.kind === 'GROUP_FAVOURITE_STYLE')!;
    // Lava (stout) 7.0 beats the IPAs (6.5, 7.0 → 6.75) and Gull (lager) 5.75.
    expect(favourite).toMatchObject({ style: 'STOUT_PORTER', value: 7, tasters: [], beer: null });
    expect(favourite.detail).toBeCloseTo((6.5 + 7 + 5.75) / 3, 6);

    // Only two styles (IPA and stout): nothing to crown.
    const twoStyles = tasting([
      [9, 4, 7, 6],
      [9, 5, 7, 7],
      [9, 5, 6, 8],
    ]);
    expect(computeAwards(twoStyles).map((a) => a.kind)).not.toContain('GROUP_FAVOURITE_STYLE');

    // Three styles but a tie at the top: no award.
    // IPAs (7, 7) and the stout (7) tie at the top.
    const tied = tasting([
      [7, 7],
      [7, 7],
      [7, 7],
      [5, 5],
    ]);
    expect(computeAwards(tied).map((a) => a.kind)).not.toContain('GROUP_FAVOURITE_STYLE');
  });

  it('only calls someone in tune when they are within a point of the group', () => {
    // Everyone is far apart: the closest taster is still 2.3 away on average.
    const scattered = tasting([
      [10, 1, 7, 3],
      [10, 1, 7, 3],
      [10, 1, 7, 3],
    ]);
    const kinds = computeAwards(scattered).map((a) => a.kind);
    expect(kinds).toContain('CONTRARIAN');
    expect(kinds).not.toContain('IN_TUNE');
  });

  it('gives nothing when there is too little to compare', () => {
    expect(computeAwards(tasting([[8, 6]]))).toEqual([]);
    // One taster: nobody to compare with.
    expect(computeAwards(tasting([[8], [6], [7], [5]]))).toEqual([]);
  });

  it('needs every taster to have scored enough beers', () => {
    // Davíð joined late and only scored the last beer.
    const late = tasting([
      [9, 4, 7, null],
      [9, 5, 7, null],
      [9, 5, 6, null],
      [8, 4, 6, 5],
    ]);
    const awards = computeAwards(late);
    expect(awards.flatMap((a) => a.tasters.map((t) => t.name))).not.toContain('Davíð');
    expect(summary(awards)).toContainEqual(['MOST_GENEROUS', 'Anna']);
  });

  it('skips awards with no clear winner, and shares a two-way tie', () => {
    const flat = tasting([
      [7, 7, 7],
      [7, 7, 7],
      [7, 7, 7],
    ]);
    // Identical scores: only the speed of submitting tells them apart.
    expect(computeAwards(flat).map((a) => a.kind)).toEqual(['QUICK_DRAW']);

    const twoGenerous = tasting([
      [9, 9, 5],
      [8, 8, 4],
      [9, 9, 6],
    ]);
    expect(computeAwards(twoGenerous).find((a) => a.kind === 'MOST_GENEROUS')!.tasters).toEqual([
      { id: 'p0', name: 'Anna' },
      { id: 'p1', name: 'Bjarni' },
    ]);
  });

  it('uses ABV only with enough spread', () => {
    const narrow = beers.map((b) => ({ ...b, abv: 5 + Number(b.id.slice(1)) / 10 }));
    const awards = computeAwards(
      tasting(
        [
          [9, 4, 7, 6],
          [9, 5, 7, 7],
          [9, 5, 6, 8],
          [8, 4, 6, 5],
        ],
        narrow,
      ),
    );
    expect(awards.map((a) => a.kind)).not.toContain('LIKES_IT_STRONG');
  });
});

describe('selectAwards', () => {
  it('keeps the first 6 and names each taster at most twice', () => {
    const picked = selectAwards(computeAwards(party));
    expect(summary(picked)).toEqual([
      ['GROUP_FAVOURITE_STYLE', 'STOUT_PORTER'],
      ['MOST_GENEROUS', 'Anna'],
      ['TOUGHEST_CRITIC', 'Bjarni'],
      ['STYLE_FAN', 'Anna'],
      ['IN_TUNE', 'Cecilía'],
      ['FULL_RANGE', 'Davíð'],
    ]);
  });
});

describe('personalStats', () => {
  it('gives each taster their own figures', () => {
    expect(personalStats(party, 'p0')).toEqual({
      vsOthers: expect.closeTo(2.9167, 4),
      favouriteStyle: 'IPA',
      tasteTwin: null, // Cecilía and Davíð are equally close
    });
    expect(personalStats(party, 'p2')).toEqual({
      vsOthers: expect.closeTo(-0.0833, 4),
      favouriteStyle: 'IPA',
      tasteTwin: { id: 'p3', name: 'Davíð' },
    });
  });

  it('only calls a style a favourite when it beats the taster’s other beers', () => {
    // Bjarni scores IPAs lowest of all, relative to the others.
    expect(personalStats(party, 'p1').favouriteStyle).toBeNull();
  });

  it('stays empty without enough data', () => {
    expect(personalStats(tasting([[8, 6]]), 'p0')).toEqual({
      vsOthers: null,
      favouriteStyle: null,
      tasteTwin: null,
    });
  });
});
