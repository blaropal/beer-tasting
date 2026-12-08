import {
  beerResult,
  computeAwards,
  type AwardsInput,
  rankByScore,
  toNumber,
  type Fraction,
  type FinalResults,
  type RankingEntry,
} from '@beer/shared';
import type { RoomRow } from '../db/schema.ts';
import { listParticipants } from './participants.ts';
import {
  loadCriteria,
  loadLineup,
  loadRounds,
  loadSheets,
  type LoadedSheet,
  type Reader,
} from './queries.ts';

/** A sheet's note as the group may see it: only shared comments, never private notes. */
export const sharedComment = (room: Pick<RoomRow, 'sharedComments'>, note: string | null) =>
  room.sharedComments ? note : null;

const num = (f: Fraction | null) => (f === null ? null : toNumber(f));

export type ComputedResults = FinalResults & {
  /** Raw sheets per beer, for building a taster's personal results (with notes). */
  rawSheets: { beerId: string; sheets: LoadedSheet[] }[];
  /** What the awards were computed from, for a taster's personal stats. */
  awardsInput: AwardsInput;
};

/**
 * Final ranking over the revealed rounds (DESIGN.md §3.4, §5.2). Skipped
 * beers are left out; ties share a rank and keep tasting order; ranking uses
 * exact fractions, display values are plain numbers.
 */
export function computeResults(db: Reader, room: RoomRow): ComputedResults {
  const criteria = loadCriteria(db, room.id);
  const lineup = loadLineup(db, room);
  const revealed = loadRounds(db, room.id).filter((r) => r.status === 'REVEALED');
  const allSheets = loadSheets(
    db,
    revealed.map((r) => r.id),
  );

  const perBeer = revealed.map((round) => {
    const beer = lineup.find((b) => b.id === round.beerId);
    const sheets = allSheets.filter((s) => s.roundId === round.id);
    const result = beerResult(round.beerId, sheets, criteria);
    return { round, beer, sheets, result, score: result.score };
  });

  const ranking: RankingEntry[] = rankByScore(perBeer).map((entry) => ({
    beerId: entry.round.beerId,
    name: entry.beer?.name ?? '',
    brewery: entry.beer?.brewery ?? null,
    rank: entry.rank,
    score: num(entry.result.score),
    criterionAverages: Object.fromEntries(
      Object.entries(entry.result.criterionAverages).map(([id, avg]) => [id, num(avg)]),
    ),
    sheetCount: entry.result.sheetCount,
  }));

  const sheetViews = perBeer.map(({ round, sheets, result }) => ({
    beerId: round.beerId,
    sheets: sheets.map((s, i) => ({
      participantId: s.participantId,
      scores: s.scores,
      total: toNumber(result.totals[i]!.total),
      comment: sharedComment(room, s.note),
    })),
  }));

  // Awards (DESIGN.md §5.4): revealed beers in tasting order, first-submit times.
  const awardsInput: AwardsInput = {
    beers: perBeer.map(({ round, beer }) => ({
      id: round.beerId,
      name: beer?.name ?? '',
      style: beer?.style ?? null,
      abv: beer?.abv ?? null,
    })),
    tasters: listParticipants(db, room.id).map((p) => ({ id: p.id, name: p.displayName })),
    sheets: perBeer.flatMap(({ round, sheets }, b) =>
      sheets.map((s, i) => ({
        beerId: round.beerId,
        participantId: s.participantId,
        total: sheetViews[b]!.sheets[i]!.total,
        secondsToSubmit: Math.max(
          0,
          (Date.parse(s.submittedAt) - Date.parse(round.openedAt)) / 1000,
        ),
      })),
    ),
  };

  return {
    ranking,
    sheets: sheetViews,
    awards: computeAwards(awardsInput),
    awardsInput,
    rawSheets: perBeer.map(({ round, sheets }) => ({ beerId: round.beerId, sheets })),
  };
}
