import { asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import {
  beers,
  criteria,
  rounds,
  scores,
  scoreSheets,
  type BeerRow,
  type CriterionRow,
  type RoomRow,
  type RoundRow,
} from '../db/schema.ts';

/** A database handle or an open transaction. */
export type Reader = Pick<Db, 'select'>;

export function loadCriteria(db: Reader, roomId: string): CriterionRow[] {
  return db
    .select()
    .from(criteria)
    .where(eq(criteria.roomId, roomId))
    .orderBy(asc(criteria.position))
    .all();
}

/** Beers in configured order in LOBBY, tasting order once started. */
export function loadLineup(db: Reader, room: Pick<RoomRow, 'id' | 'status'>): BeerRow[] {
  const rows = db
    .select()
    .from(beers)
    .where(eq(beers.roomId, room.id))
    .orderBy(asc(beers.configPosition))
    .all();
  if (room.status === 'LOBBY') return rows;
  return [...rows].sort((a, b) => (a.tastingPosition ?? 0) - (b.tastingPosition ?? 0));
}

export function loadRounds(db: Reader, roomId: string): RoundRow[] {
  return db.select().from(rounds).where(eq(rounds.roomId, roomId)).orderBy(asc(rounds.index)).all();
}

export type LoadedSheet = {
  roundId: string;
  participantId: string;
  note: string | null;
  submittedAt: string;
  scores: Record<string, number>;
};

/** Sheets with their scores for the given rounds, in submission order. */
export function loadSheets(db: Reader, roundIds: readonly string[]): LoadedSheet[] {
  if (roundIds.length === 0) return [];
  const sheetRows = db
    .select()
    .from(scoreSheets)
    .where(inArray(scoreSheets.roundId, [...roundIds]))
    .orderBy(asc(scoreSheets.submittedAt))
    .all();
  if (sheetRows.length === 0) return [];
  const scoreRows = db
    .select()
    .from(scores)
    .where(
      inArray(
        scores.sheetId,
        sheetRows.map((s) => s.id),
      ),
    )
    .all();
  return sheetRows.map((sheet) => ({
    roundId: sheet.roundId,
    participantId: sheet.participantId,
    note: sheet.note,
    submittedAt: sheet.submittedAt,
    scores: Object.fromEntries(
      scoreRows.filter((s) => s.sheetId === sheet.id).map((s) => [s.criterionId, s.value]),
    ),
  }));
}
