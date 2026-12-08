import {
  allSubmitted,
  beerResult,
  canRevealFinal,
  nextUpBeer,
  personalStats,
  remainingBeers,
  toNumber,
  weightedTotal,
  withoutNumbers,
  type BeerView,
  type Fraction,
  type HostSnapshot,
  type HostTasting,
  type Progress,
  type RoomInfo,
  type RoomMachineState,
  type RoundResult,
  type TasterSnapshot,
} from '@beer/shared';
import type { BeerRow, CriterionRow, ParticipantRow, RoomRow, RoundRow } from '../db/schema.ts';
import { loadMachineState } from './machine.ts';
import { listRemotes } from './pairing.ts';
import { listParticipants } from './participants.ts';
import { computeResults, sharedComment } from './results.ts';
import {
  loadCriteria,
  loadLineup,
  loadRounds,
  loadSheets,
  type LoadedSheet,
  type Reader,
} from './queries.ts';

/**
 * Role-filtered snapshots (DESIGN.md §7.2). This is a privacy boundary:
 * taster snapshots never contain other tasters' scores or notes or upcoming
 * beers; no snapshot contains notes of others, password or token hashes.
 */

export { loadLineup };

export function toBeerView(row: BeerRow): BeerView {
  return {
    id: row.id,
    source: row.source,
    externalId: row.externalId,
    name: row.name,
    brewery: row.brewery,
    style: row.style,
    abv: row.abv,
    volumeMl: row.volumeMl,
    country: row.country,
    ibu: row.ibu,
    description: row.description,
    imageUrl: row.imageUrl,
    configPosition: row.configPosition,
    tastingPosition: row.tastingPosition,
    skipped: row.skipped,
  };
}

function roomInfo(room: RoomRow): RoomInfo {
  return {
    code: room.code,
    name: room.name,
    status: room.status,
    orderMode: room.orderMode,
    createdAt: room.createdAt,
    sharedComments: room.sharedComments,
  };
}

const criterionView = ({ id, name, weight, position }: CriterionRow) => ({
  id,
  name,
  weight,
  position,
});

const num = (f: Fraction | null) => (f === null ? null : toNumber(f));

function roundResult(
  room: RoomRow,
  round: RoundRow,
  sheets: LoadedSheet[],
  criteria: CriterionRow[],
) {
  const result = beerResult(round.beerId, sheets, criteria);
  return {
    score: num(result.score),
    criterionAverages: Object.fromEntries(
      Object.entries(result.criterionAverages).map(([id, avg]) => [id, num(avg)]),
    ),
    sheetCount: result.sheetCount,
    sheets: sheets.map((s, i) => ({
      participantId: s.participantId,
      scores: s.scores,
      total: toNumber(result.totals[i]!.total),
      comment: sharedComment(room, s.note),
    })),
  };
}

function progressOf(machine: RoomMachineState): Progress | null {
  const current = machine.currentRoundIndex;
  if (current === null) return null;
  const tasted = machine.rounds.filter((r) => r.status !== 'SKIPPED');
  const position = tasted.filter((r) => r.index <= current).length;
  const total = tasted.length + remainingBeers(machine).length;
  return position === 0 ? null : { position, total };
}

type RoomFacts = {
  machine: RoomMachineState;
  criteria: CriterionRow[];
  lineup: BeerRow[];
  current: RoundRow | null;
  currentSheets: LoadedSheet[];
};

function loadFacts(db: Reader, room: RoomRow): RoomFacts {
  const criteria = loadCriteria(db, room.id);
  const lineup = loadLineup(db, room);
  const machine = loadMachineState(db, room);
  const current =
    room.currentRoundIndex === null
      ? null
      : (loadRounds(db, room.id).find((r) => r.index === room.currentRoundIndex) ?? null);
  const currentSheets = current ? loadSheets(db, [current.id]) : [];
  return { machine, criteria, lineup, current, currentSheets };
}

function hostTasting(room: RoomRow, facts: RoomFacts): HostTasting | null {
  const { machine, current, currentSheets, criteria } = facts;
  if (machine.status === 'LOBBY') return null;
  return {
    round: current && {
      index: current.index,
      status: current.status,
      beerId: current.beerId,
      submittedBy: currentSheets.map((s) => s.participantId),
      reopened: current.status === 'OPEN' && current.reopenedCount > 0,
      // Values are only revealed with the round (DESIGN.md §7.2).
      result:
        current.status === 'REVEALED' ? roundResult(room, current, currentSheets, criteria) : null,
    },
    progress: progressOf(machine),
    nextUpBeerId: nextUpBeer(machine)?.id ?? null,
    remainingCount: remainingBeers(machine).length,
    allSubmitted: allSubmitted(machine),
    canRevealFinal: canRevealFinal(machine),
  };
}

/** Who is connected right now; the hub implements this. */
export type Presence = {
  isOnline: (participantId: string) => boolean;
  isRemoteOnline: (remoteId: string) => boolean;
};
const nobodyOnline: Presence = { isOnline: () => false, isRemoteOnline: () => false };

export function loadHostSnapshot(
  db: Reader,
  room: RoomRow,
  presence: Presence = nobodyOnline,
): HostSnapshot {
  const facts = loadFacts(db, room);
  return {
    role: 'host',
    room: roomInfo(room),
    criteria: facts.criteria.map(criterionView),
    beers: facts.lineup.map(toBeerView),
    participants: listParticipants(db, room.id).map((p) => ({
      id: p.id,
      displayName: p.displayName,
      online: presence.isOnline(p.id),
      removed: p.removedAt !== null,
      joinedAt: p.joinedAt,
    })),
    tasting: hostTasting(room, facts),
    results: room.status === 'FINISHED' ? publicResults(db, room) : null,
    remotes: listRemotes(db, room.id).map((r) => ({
      id: r.id,
      label: r.label,
      createdAt: r.createdAt,
      online: presence.isRemoteOnline(r.id),
    })),
  };
}

/** Results without the raw sheets (which carry notes). */
function publicResults(db: Reader, room: RoomRow) {
  const { ranking, sheets, awards } = computeResults(db, room);
  return { ranking, sheets, awards };
}

function tasterFinal(db: Reader, room: RoomRow, me: ParticipantRow, criteria: CriterionRow[]) {
  const results = computeResults(db, room);
  return {
    // Group ranking with scores only; per-criterion averages stay on the big screen.
    ranking: results.ranking.map(({ criterionAverages: _omit, ...entry }) => entry),
    mine: results.rawSheets.flatMap(({ beerId, sheets }) =>
      sheets
        .filter((s) => s.participantId === me.id)
        .map((s) => ({
          beerId,
          scores: s.scores,
          total: toNumber(weightedTotal(s.scores, criteria)),
          note: s.note,
        })),
    ),
    // Other tasters' figures stay on the big screen (DESIGN.md §9.4).
    awards: withoutNumbers(results.awards),
    personal: personalStats(results.awardsInput, me.id),
  };
}

export function loadTasterSnapshot(db: Reader, room: RoomRow, me: ParticipantRow): TasterSnapshot {
  const facts = loadFacts(db, room);
  const { current, currentSheets, criteria, lineup } = facts;
  const beer = current ? lineup.find((b) => b.id === current.beerId) : undefined;
  const mine = currentSheets.find((s) => s.participantId === me.id);

  let result: RoundResult | null = null;
  if (current?.status === 'REVEALED') {
    // Group aggregates only: never other tasters' sheets.
    const { score, criterionAverages, sheetCount } = roundResult(
      room,
      current,
      currentSheets,
      criteria,
    );
    result = { score, criterionAverages, sheetCount };
  }

  return {
    role: 'taster',
    room: roomInfo(room),
    me: { id: me.id, displayName: me.displayName, removed: me.removedAt !== null },
    criteria: criteria.map(criterionView),
    round:
      current && beer && current.status !== 'SKIPPED'
        ? {
            index: current.index,
            status: current.status,
            beer: toBeerView(beer),
            reopened: current.status === 'OPEN' && current.reopenedCount > 0,
            mySheet: mine
              ? {
                  scores: mine.scores,
                  note: mine.note,
                  total: toNumber(weightedTotal(mine.scores, criteria)),
                }
              : null,
            result,
          }
        : null,
    progress: progressOf(facts.machine),
    final: room.status === 'FINISHED' ? tasterFinal(db, room, me, criteria) : null,
  };
}
