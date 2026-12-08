import type { RankingEntry } from '@beer/shared';

/**
 * Timing of the final reveal on the big screen (DESIGN.md §3.4): the podium
 * rises 3rd → 2nd → 1st, and only then do the full ranking and the awards
 * appear, so the table can't spoil the winner.
 */
export const PODIUM_STEP_DELAY_S: Record<number, number> = { 3: 0.3, 2: 1.3, 1: 2.3 };
/** The last step's rise (0.8 s, see `.podium-rise`) ends here, plus a short pause. */
const PODIUM_DONE_MS = 3400;
const AWARDS_AFTER_RANKING_MS = 700;

/** With fewer than two ranked beers there is no podium to wait for. */
export function hasPodium(ranking: Pick<RankingEntry, 'rank'>[]): boolean {
  return ranking.filter((r) => r.rank !== null).length >= 2;
}

export function revealTimes(ranking: Pick<RankingEntry, 'rank'>[]) {
  const rankingMs = hasPodium(ranking) ? PODIUM_DONE_MS : 0;
  return { rankingMs, awardsMs: rankingMs + AWARDS_AFTER_RANKING_MS };
}
