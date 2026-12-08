import { z } from 'zod';

/**
 * Light-hearted awards for the final screen (DESIGN.md §5.4). Pure: the
 * server feeds in revealed beers and sheet totals, clients only translate
 * `kind` and format the numbers.
 */

export const AWARD_KINDS = [
  'GROUP_FAVOURITE_STYLE',
  'MOST_GENEROUS',
  'TOUGHEST_CRITIC',
  'STYLE_FAN',
  'CONTRARIAN',
  'IN_TUNE',
  'FULL_RANGE',
  'FENCE_SITTER',
  'TASTE_TWINS',
  'POLAR_OPPOSITES',
  'LONE_CHAMPION',
  'LIKES_IT_STRONG',
  'LIKES_IT_LIGHT',
  'QUICK_DRAW',
  'MOST_DIVISIVE_BEER',
  'CONSENSUS_BEER',
] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];

/** Style families for STYLE_FAN and "favourite style"; other labels are used as-is. */
export const STYLE_FAMILIES = [
  'IPA',
  'STOUT_PORTER',
  'SOUR',
  'WHEAT',
  'BELGIAN',
  'DARK_LAGER',
  'LAGER',
] as const;
export type StyleFamily = (typeof STYLE_FAMILIES)[number];

const FAMILY_PATTERNS: [StyleFamily, RegExp][] = [
  ['IPA', /\bipa\b|pale ale/i],
  ['STOUT_PORTER', /stout|porter/i],
  ['SOUR', /sour|gose|gueuze|geuze|lambic|flanders/i],
  ['WHEAT', /wheat|weizen|weiss|witbier|\bwit\b|hveiti/i],
  ['BELGIAN', /belgian|dubbel|tripel|quadrupel|\bquad\b|saison|brune/i],
  ['DARK_LAGER', /dunkel|schwarz|dark lager|bock|märzen|marzen/i],
  ['LAGER', /lager|pils|helles|kölsch|kolsch|kellerbier/i],
];

/** A beer's style family, or its own label when no family fits; null without a style. */
export function styleFamily(style: string | null): string | null {
  const label = style?.trim();
  if (!label) return null;
  return FAMILY_PATTERNS.find(([, pattern]) => pattern.test(label))?.[0] ?? label;
}

export const awardSchema = z.object({
  kind: z.enum(AWARD_KINDS),
  /** The taster(s) it goes to; two for pair awards and shared ties. Empty for beer awards. */
  tasters: z.array(z.object({ id: z.string(), name: z.string() })),
  beer: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** A StyleFamily code or a raw style label (STYLE_FAN only). */
  style: z.string().nullable(),
  /** The number behind the award; its meaning depends on `kind` (see computeAwards). */
  value: z.number(),
  /** A second number, e.g. the others' average for LONE_CHAMPION. */
  detail: z.number().nullable(),
});
export type Award = z.infer<typeof awardSchema>;

export const personalStatsSchema = z.object({
  /** Mean difference from the others on the same beers; null if not enough data. */
  vsOthers: z.number().nullable(),
  /** StyleFamily code or raw label. */
  favouriteStyle: z.string().nullable(),
  tasteTwin: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type PersonalStats = z.infer<typeof personalStatsSchema>;

export type AwardsInput = {
  /** Revealed beers, in tasting order. */
  beers: { id: string; name: string; style: string | null; abv: number | null }[];
  /** In join order (decides ties deterministically). */
  tasters: { id: string; name: string }[];
  sheets: {
    beerId: string;
    participantId: string;
    total: number;
    /** From the round opening to this taster's first submit. */
    secondsToSubmit: number | null;
  }[];
};

// Thresholds (DESIGN.md §5.4); starting values, to tune after real tastings.
export const AWARD_RULES = {
  minBeersPerTaster: 3,
  /** GROUP_FAVOURITE_STYLE needs this many different styles to compare. */
  minStylesForFavourite: 3,
  generous: 0.25,
  /** IN_TUNE only when someone is really close to the group on average. */
  inTune: 1,
  styleFan: 0.5,
  maxStyleFans: 2,
  fenceSitter: 0.6,
  pairMinShared: 3,
  loneChampion: 1.5,
  abvCorrelation: 0.6,
  abvMinBeers: 4,
  abvMinSpread: 2,
  beerMinSheets: 3,
  maxShown: 6,
  maxPerTaster: 2,
} as const;

const EPS = 1e-9;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const stdev = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
function pearson(xs: number[], ys: number[]): number | null {
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let dx = 0;
  let dy = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i]! - my);
    dx += (x - mx) ** 2;
    dy += (ys[i]! - my) ** 2;
  });
  return dx < EPS || dy < EPS ? null : num / Math.sqrt(dx * dy);
}

type Candidate<T> = { item: T; score: number };

/**
 * The best-scoring items (highest, or lowest with `lowest`). Null when there
 * is no clear winner: nothing qualifies, or more than two share the top.
 */
function best<T>(candidates: Candidate<T>[], lowest = false): { items: T[]; score: number } | null {
  if (candidates.length === 0) return null;
  const sign = lowest ? -1 : 1;
  const top = Math.max(...candidates.map((c) => sign * c.score));
  const items = candidates.filter((c) => Math.abs(sign * c.score - top) < EPS).map((c) => c.item);
  return items.length > 2 ? null : { items, score: sign * top };
}

type Deviation = { beerId: string; d: number; total: number };

/** Shared facts derived once per room. */
function analyse(input: AwardsInput) {
  const sheetsOf = new Map<string, AwardsInput['sheets']>();
  for (const s of input.sheets) sheetsOf.set(s.beerId, [...(sheetsOf.get(s.beerId) ?? []), s]);
  const beerIds = new Set(input.beers.map((b) => b.id));
  const scoredBeers = input.beers.filter((b) => (sheetsOf.get(b.id)?.length ?? 0) > 0);

  // d(p, b): this taster's total minus the mean of the *other* tasters' totals.
  const deviations = new Map<string, Deviation[]>();
  for (const s of input.sheets) {
    if (!beerIds.has(s.beerId)) continue;
    const others = (sheetsOf.get(s.beerId) ?? []).filter(
      (o) => o.participantId !== s.participantId,
    );
    if (others.length === 0) continue;
    const d = s.total - mean(others.map((o) => o.total));
    deviations.set(s.participantId, [
      ...(deviations.get(s.participantId) ?? []),
      { beerId: s.beerId, d, total: s.total },
    ]);
  }

  const needed = Math.max(AWARD_RULES.minBeersPerTaster, Math.ceil(scoredBeers.length / 2));
  const eligible = input.tasters.filter((t) => (deviations.get(t.id)?.length ?? 0) >= needed);
  const ds = (id: string) => deviations.get(id) ?? [];
  const totalsOf = (id: string) => input.sheets.filter((s) => s.participantId === id);
  const familyOf = new Map(input.beers.map((b) => [b.id, styleFamily(b.style)]));

  /** Mean |t(p,b) − t(q,b)| over the beers both scored, if they share enough. */
  function pairDistance(p: string, q: string): number | null {
    const theirs = new Map(totalsOf(q).map((s) => [s.beerId, s.total]));
    const diffs = totalsOf(p).flatMap((s) => {
      const other = theirs.get(s.beerId);
      return other === undefined ? [] : [Math.abs(s.total - other)];
    });
    return diffs.length >= AWARD_RULES.pairMinShared ? mean(diffs) : null;
  }

  return { sheetsOf, scoredBeers, eligible, ds, totalsOf, familyOf, pairDistance };
}

/**
 * Every award whose conditions are met, in display priority (DESIGN.md §5.4).
 * `value` is: the style's average beer score, with the other styled beers'
 * average in `detail` (GROUP_FAVOURITE_STYLE), mean difference vs the others (MOST_GENEROUS, TOUGHEST_CRITIC,
 * STYLE_FAN), mean absolute difference (CONTRARIAN, IN_TUNE, pair awards),
 * standard deviation (FULL_RANGE, FENCE_SITTER, beer awards), the taster's
 * total with the others' mean in `detail` (LONE_CHAMPION), a correlation
 * (LIKES_IT_*), or median seconds (QUICK_DRAW).
 */
export function computeAwards(input: AwardsInput): Award[] {
  const a = analyse(input);
  const awards: Award[] = [];
  const nameOf = new Map(input.tasters.map((t) => [t.id, t.name]));
  const tasterRefs = (ids: string[]) => ids.map((id) => ({ id, name: nameOf.get(id) ?? '' }));
  const beerName = new Map(input.beers.map((b) => [b.id, b.name]));
  const add = (
    kind: AwardKind,
    ids: string[],
    value: number,
    extra: { beerId?: string; style?: string; detail?: number } = {},
  ) =>
    awards.push({
      kind,
      tasters: tasterRefs(ids),
      beer: extra.beerId ? { id: extra.beerId, name: beerName.get(extra.beerId) ?? '' } : null,
      style: extra.style ?? null,
      value,
      detail: extra.detail ?? null,
    });

  const eligible = a.eligible.map((t) => t.id);
  const meanD = eligible.map((id) => ({ item: id, score: mean(a.ds(id).map((x) => x.d)) }));
  const meanAbsD = eligible.map((id) => ({
    item: id,
    score: mean(a.ds(id).map((x) => Math.abs(x.d))),
  }));
  const spread = eligible.map((id) => ({
    item: id,
    score: stdev(a.totalsOf(id).map((s) => s.total)),
  }));
  const twoOrMore = eligible.length >= 2;
  const threeOrMore = eligible.length >= 3;

  // The group's favourite style: the family whose beers scored highest on
  // average, among at least 3 styles and scored by at least 2 tasters.
  const scorers = new Set(input.sheets.map((s) => s.participantId));
  const beerScores = a.scoredBeers.flatMap((beer) => {
    const family = a.familyOf.get(beer.id);
    const totals = (a.sheetsOf.get(beer.id) ?? []).map((s) => s.total);
    return family ? [{ family, score: mean(totals) }] : [];
  });
  const families = [...new Set(beerScores.map((b) => b.family))];
  if (scorers.size >= 2 && families.length >= AWARD_RULES.minStylesForFavourite) {
    const favourite = best(
      families.map((family) => ({
        item: family,
        score: mean(beerScores.filter((b) => b.family === family).map((b) => b.score)),
      })),
    );
    if (favourite?.items.length === 1) {
      const [family] = favourite.items;
      const others = beerScores.filter((b) => b.family !== family).map((b) => b.score);
      add('GROUP_FAVOURITE_STYLE', [], favourite.score, {
        style: family!,
        detail: mean(others),
      });
    }
  }

  if (twoOrMore) {
    const generous = best(meanD);
    if (generous && generous.score > AWARD_RULES.generous) {
      add('MOST_GENEROUS', generous.items, generous.score);
    }
    const tough = best(meanD, true);
    if (tough && tough.score < -AWARD_RULES.generous) {
      add('TOUGHEST_CRITIC', tough.items, tough.score);
    }

    // The style families with the most beers, then the taster who rated them highest.
    const families = new Map<string, number>();
    for (const beer of a.scoredBeers) {
      const family = a.familyOf.get(beer.id);
      if (family) families.set(family, (families.get(family) ?? 0) + 1);
    }
    const bigFamilies = [...families]
      .filter(([, count]) => count >= 2)
      .sort((x, y) => y[1] - x[1])
      .slice(0, AWARD_RULES.maxStyleFans);
    for (const [family] of bigFamilies) {
      const fans = eligible.flatMap((id) => {
        const inFamily = a.ds(id).filter((x) => a.familyOf.get(x.beerId) === family);
        return inFamily.length >= 2 ? [{ item: id, score: mean(inFamily.map((x) => x.d)) }] : [];
      });
      const fan = best(fans);
      if (fan && fan.score >= AWARD_RULES.styleFan) {
        add('STYLE_FAN', fan.items, fan.score, { style: family });
      }
    }
  }

  if (threeOrMore) {
    const contrarian = best(meanAbsD);
    const inTune = best(meanAbsD, true);
    if (contrarian && inTune && contrarian.score - inTune.score > EPS) {
      add('CONTRARIAN', contrarian.items, contrarian.score);
      if (inTune.score < AWARD_RULES.inTune) add('IN_TUNE', inTune.items, inTune.score);
    }
  }

  if (twoOrMore) {
    const wide = best(spread);
    if (wide && wide.score > EPS) add('FULL_RANGE', wide.items, wide.score);
    const narrow = best(spread, true);
    if (
      narrow &&
      narrow.score < AWARD_RULES.fenceSitter &&
      !narrow.items.some((id) => wide?.items.includes(id))
    ) {
      add('FENCE_SITTER', narrow.items, narrow.score);
    }
  }

  if (threeOrMore) {
    const pairs: Candidate<[string, string]>[] = [];
    eligible.forEach((p, i) =>
      eligible.slice(i + 1).forEach((q) => {
        const distance = a.pairDistance(p, q);
        if (distance !== null) pairs.push({ item: [p, q], score: distance });
      }),
    );
    // Pairs tie more often than single tasters; the first pair in join order wins.
    const closest = [...pairs].sort((x, y) => x.score - y.score)[0];
    const furthest = [...pairs].sort((x, y) => y.score - x.score)[0];
    if (closest && furthest && furthest.score - closest.score > EPS) {
      add('TASTE_TWINS', closest.item, closest.score);
      add('POLAR_OPPOSITES', furthest.item, furthest.score);
    }
  }

  // The single most enthusiastic score compared with everyone else's.
  const champion = input.tasters
    .flatMap((t) => a.ds(t.id).map((x) => ({ id: t.id, ...x })))
    .reduce<(Deviation & { id: string }) | null>(
      (top, x) => (!top || x.d > top.d + EPS ? x : top),
      null,
    );
  if (twoOrMore && champion && champion.d >= AWARD_RULES.loneChampion) {
    add('LONE_CHAMPION', [champion.id], champion.total, {
      beerId: champion.beerId,
      detail: champion.total - champion.d,
    });
  }

  if (twoOrMore) {
    const abvOf = new Map(input.beers.map((b) => [b.id, b.abv]));
    const correlations = eligible.flatMap((id) => {
      const rows = a.totalsOf(id).flatMap((s) => {
        const abv = abvOf.get(s.beerId);
        return abv === null || abv === undefined ? [] : [{ abv, total: s.total }];
      });
      if (rows.length < AWARD_RULES.abvMinBeers) return [];
      const abvs = rows.map((r) => r.abv);
      if (Math.max(...abvs) - Math.min(...abvs) < AWARD_RULES.abvMinSpread) return [];
      const r = pearson(
        abvs,
        rows.map((row) => row.total),
      );
      return r === null ? [] : [{ item: id, score: r }];
    });
    const strong = best(correlations);
    if (strong && strong.score >= AWARD_RULES.abvCorrelation) {
      add('LIKES_IT_STRONG', strong.items, strong.score);
    }
    const light = best(correlations, true);
    if (light && light.score <= -AWARD_RULES.abvCorrelation) {
      add('LIKES_IT_LIGHT', light.items, light.score);
    }

    const speeds = eligible.flatMap((id) => {
      const seconds = a
        .totalsOf(id)
        .flatMap((s) => (s.secondsToSubmit === null ? [] : [s.secondsToSubmit]));
      return seconds.length >= AWARD_RULES.minBeersPerTaster
        ? [{ item: id, score: median(seconds) }]
        : [];
    });
    const quick = best(speeds, true);
    if (quick) add('QUICK_DRAW', quick.items, quick.score);
  }

  const beerSpreads = a.scoredBeers.flatMap((beer) => {
    const totals = (a.sheetsOf.get(beer.id) ?? []).map((s) => s.total);
    return totals.length >= AWARD_RULES.beerMinSheets
      ? [{ item: beer.id, score: stdev(totals) }]
      : [];
  });
  if (beerSpreads.length >= 2) {
    const divisive = [...beerSpreads].sort((x, y) => y.score - x.score)[0]!;
    const consensus = [...beerSpreads].sort((x, y) => x.score - y.score)[0]!;
    if (divisive.score - consensus.score > EPS) {
      add('MOST_DIVISIVE_BEER', [], divisive.score, { beerId: divisive.item });
      add('CONSENSUS_BEER', [], consensus.score, { beerId: consensus.item });
    }
  }

  return awards;
}

/**
 * The dashboard's pick (DESIGN.md §5.4): up to 6, in priority order, naming
 * each taster at most twice so the awards spread around the room.
 */
export function selectAwards(awards: Award[]): Award[] {
  const named = new Map<string, number>();
  const picked: Award[] = [];
  for (const award of awards) {
    if (picked.length >= AWARD_RULES.maxShown) break;
    if (award.tasters.some((t) => (named.get(t.id) ?? 0) >= AWARD_RULES.maxPerTaster)) continue;
    for (const t of award.tasters) named.set(t.id, (named.get(t.id) ?? 0) + 1);
    picked.push(award);
  }
  return picked;
}

/** A taster's own figures for their phone (DESIGN.md §5.4); null where data is thin. */
export function personalStats(input: AwardsInput, participantId: string): PersonalStats {
  const a = analyse(input);
  const eligible = a.eligible.some((t) => t.id === participantId);
  const mine = a.ds(participantId);

  let favouriteStyle: string | null = null;
  const byFamily = new Map<string, number[]>();
  for (const x of mine) {
    const family = a.familyOf.get(x.beerId);
    if (family) byFamily.set(family, [...(byFamily.get(family) ?? []), x.d]);
  }
  // A favourite needs ≥ 2 of its beers, and to beat this taster's beers of other styles.
  const candidates = [...byFamily].filter(([family, d]) => {
    const rest = mine.filter((x) => a.familyOf.get(x.beerId) !== family).map((x) => x.d);
    return d.length >= 2 && rest.length > 0 && mean(d) > mean(rest) + EPS;
  });
  if (eligible && candidates.length > 0) {
    const top = best(candidates.map(([family, d]) => ({ item: family, score: mean(d) })));
    if (top?.items.length === 1) favouriteStyle = top.items[0]!;
  }

  let tasteTwin: PersonalStats['tasteTwin'] = null;
  if (eligible && a.eligible.length >= 3) {
    const others = a.eligible.flatMap((t) => {
      if (t.id === participantId) return [];
      const distance = a.pairDistance(participantId, t.id);
      return distance === null ? [] : [{ item: t, score: distance }];
    });
    const twin = best(others, true);
    if (twin?.items.length === 1) tasteTwin = twin.items[0]!;
  }

  return {
    vsOthers: eligible ? mean(mine.map((x) => x.d)) : null,
    favouriteStyle,
    tasteTwin,
  };
}
