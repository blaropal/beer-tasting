import {
  beerResult,
  rankByScore,
  toNumber,
  type Fraction,
  type FinalResults,
  type RankingEntry,
} from '@beer/shared';
import type { RoomRow } from '../db/schema.ts';
import {
  loadCriteria,
  loadLineup,
  loadRounds,
  loadSheets,
  type LoadedSheet,
  type Reader,
} from './queries.ts';

const num = (f: Fraction | null) => (f === null ? null : toNumber(f));

export type ComputedResults = FinalResults & {
  /** Raw sheets per beer, for building a taster's personal results (with notes). */
  rawSheets: { beerId: string; sheets: LoadedSheet[] }[];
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

  return {
    ranking,
    sheets: perBeer.map(({ round, sheets, result }) => ({
      beerId: round.beerId,
      sheets: sheets.map((s, i) => ({
        participantId: s.participantId,
        scores: s.scores,
        total: toNumber(result.totals[i]!.total),
      })),
    })),
    rawSheets: perBeer.map(({ round, sheets }) => ({ beerId: round.beerId, sheets })),
  };
}
