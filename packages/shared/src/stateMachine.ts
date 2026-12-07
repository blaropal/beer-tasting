import { shuffle as defaultShuffle } from './random.ts';
import type { RoomStatus } from './room.ts';
import { MAX_PARTICIPANTS, type OrderMode } from './schemas.ts';

/**
 * The room state machine (DESIGN.md §3.3, §4). Pure: no I/O, no clock, no
 * randomness except through the injected `shuffle`. The server loads the
 * relevant facts from the DB into a `RoomMachineState`, applies a command,
 * persists the returned state and performs the returned effects.
 *
 * Retries are safe: a command whose target state is already reached for the
 * same round (e.g. a second `reveal` of the same round) succeeds with
 * `changed: false`. A command issued against a different round fails with
 * ROUND_MISMATCH, so a stale double-click can never skip a beer.
 */

export const ROUND_STATUSES = ['OPEN', 'REVEALED', 'SKIPPED'] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];

export type MachineBeer = { readonly id: string; readonly skipped: boolean };
export type MachineRound = {
  readonly index: number;
  readonly beerId: string;
  readonly status: RoundStatus;
  /** Participants with a sheet for this round, removed ones included. */
  readonly submittedBy: readonly string[];
};
export type MachineParticipant = { readonly id: string; readonly removed: boolean };

export type RoomMachineState = {
  readonly status: RoomStatus;
  readonly orderMode: OrderMode;
  /** Configured order in LOBBY; tasting order once started. */
  readonly lineup: readonly MachineBeer[];
  readonly rounds: readonly MachineRound[];
  readonly currentRoundIndex: number | null;
  readonly participants: readonly MachineParticipant[];
};

export type RoomCommand =
  | { type: 'join'; participantId: string }
  | { type: 'removeParticipant'; participantId: string }
  | { type: 'start' }
  | { type: 'submitSheet'; participantId: string; roundIndex: number }
  | { type: 'reveal'; roundIndex: number; force: boolean }
  | { type: 'reopen'; roundIndex: number }
  | { type: 'nextBeer'; roundIndex: number }
  | { type: 'skipUpcoming'; beerId: string }
  | { type: 'skipCurrent'; roundIndex: number }
  | { type: 'endTasting'; roundIndex: number }
  | { type: 'revealFinal' };

export const TRANSITION_ERRORS = [
  'INVALID_STATE',
  'ROUND_MISMATCH',
  'ROUND_NOT_OPEN',
  'CURRENT_ROUND_OPEN',
  'NO_PARTICIPANTS',
  'NO_BEERS',
  'NO_SUBMISSIONS',
  'NOT_ALL_SUBMITTED',
  'NO_REMAINING_BEERS',
  'BEERS_REMAINING',
  'UNKNOWN_BEER',
  'BEER_NOT_UPCOMING',
  'UNKNOWN_PARTICIPANT',
  'PARTICIPANT_REMOVED',
  'ALREADY_JOINED',
  'ROOM_FULL',
] as const;
export type TransitionError = (typeof TRANSITION_ERRORS)[number];

export type Effect =
  /** Delete the round's score sheets (skip current). */
  | { type: 'discardSheets'; roundIndex: number }
  /** A new round was created and opened. */
  | { type: 'roundOpened'; roundIndex: number; beerId: string };

export type TransitionResult =
  | { ok: true; state: RoomMachineState; changed: boolean; effects: Effect[] }
  | { ok: false; error: TransitionError };

export type TransitionContext = {
  /** Used for random order at start. Defaults to a Math.random Fisher–Yates. */
  shuffle?: <T>(items: readonly T[]) => T[];
};

// --- Selectors -----------------------------------------------------------------

export function currentRound(state: RoomMachineState): MachineRound | null {
  return state.currentRoundIndex === null
    ? null
    : (state.rounds.find((r) => r.index === state.currentRoundIndex) ?? null);
}

export function activeParticipants(state: RoomMachineState): MachineParticipant[] {
  return state.participants.filter((p) => !p.removed);
}

/** Beers not yet tasted and not skipped, in tasting order. */
export function remainingBeers(state: RoomMachineState): MachineBeer[] {
  const used = new Set(state.rounds.map((r) => r.beerId));
  return state.lineup.filter((b) => !b.skipped && !used.has(b.id));
}

/** The beer the next round will open with ("Next up", DESIGN.md §3.3). */
export function nextUpBeer(state: RoomMachineState): MachineBeer | null {
  return remainingBeers(state)[0] ?? null;
}

/** Active participants who have not submitted for the current round. */
export function pendingParticipants(state: RoomMachineState): MachineParticipant[] {
  const round = currentRound(state);
  if (!round) return [];
  const submitted = new Set(round.submittedBy);
  return activeParticipants(state).filter((p) => !submitted.has(p.id));
}

/** Every participant the room waits for has submitted (DESIGN.md §3.3 step 4). */
export function allSubmitted(state: RoomMachineState): boolean {
  const round = currentRound(state);
  return round !== null && round.status === 'OPEN' && pendingParticipants(state).length === 0;
}

export function canRevealFinal(state: RoomMachineState): boolean {
  const round = currentRound(state);
  return (
    state.status === 'IN_PROGRESS' &&
    round !== null &&
    round.status !== 'OPEN' &&
    remainingBeers(state).length === 0
  );
}

// --- Transitions ---------------------------------------------------------------

const fail = (error: TransitionError): TransitionResult => ({ ok: false, error });
const unchanged = (state: RoomMachineState): TransitionResult => ({
  ok: true,
  state,
  changed: false,
  effects: [],
});
const changed = (state: RoomMachineState, effects: Effect[] = []): TransitionResult => ({
  ok: true,
  state,
  changed: true,
  effects,
});

function replaceRound(state: RoomMachineState, round: MachineRound): RoomMachineState {
  return { ...state, rounds: state.rounds.map((r) => (r.index === round.index ? round : r)) };
}

/** Opens the next remaining beer as round `index`. Caller checks one remains. */
function openRound(state: RoomMachineState, index: number, beer: MachineBeer) {
  const round: MachineRound = { index, beerId: beer.id, status: 'OPEN', submittedBy: [] };
  return {
    state: { ...state, rounds: [...state.rounds, round], currentRoundIndex: index },
    effect: { type: 'roundOpened', roundIndex: index, beerId: beer.id } as const,
  };
}

/** Guard shared by round-scoped host commands. */
function currentRoundFor(
  state: RoomMachineState,
  roundIndex: number,
): MachineRound | TransitionError {
  if (state.status !== 'IN_PROGRESS') return 'INVALID_STATE';
  if (roundIndex !== state.currentRoundIndex) return 'ROUND_MISMATCH';
  return currentRound(state) ?? 'INVALID_STATE';
}

export function transition(
  state: RoomMachineState,
  command: RoomCommand,
  ctx: TransitionContext = {},
): TransitionResult {
  switch (command.type) {
    case 'join': {
      if (state.status === 'FINISHED') return fail('INVALID_STATE');
      if (state.participants.some((p) => p.id === command.participantId)) {
        return fail('ALREADY_JOINED');
      }
      if (activeParticipants(state).length >= MAX_PARTICIPANTS) return fail('ROOM_FULL');
      return changed({
        ...state,
        participants: [...state.participants, { id: command.participantId, removed: false }],
      });
    }

    case 'removeParticipant': {
      if (state.status === 'FINISHED') return fail('INVALID_STATE');
      const participant = state.participants.find((p) => p.id === command.participantId);
      if (!participant) return fail('UNKNOWN_PARTICIPANT');
      if (participant.removed) return unchanged(state);
      return changed({
        ...state,
        participants: state.participants.map((p) =>
          p.id === command.participantId ? { ...p, removed: true } : p,
        ),
      });
    }

    case 'start': {
      if (state.status !== 'LOBBY') return fail('INVALID_STATE');
      if (activeParticipants(state).length === 0) return fail('NO_PARTICIPANTS');
      const beers = state.lineup.filter((b) => !b.skipped);
      if (beers.length === 0) return fail('NO_BEERS');
      const shuffle = ctx.shuffle ?? defaultShuffle;
      const lineup = state.orderMode === 'RANDOM' ? shuffle(beers) : beers;
      const first = lineup[0] as MachineBeer;
      const opened = openRound({ ...state, status: 'IN_PROGRESS', lineup, rounds: [] }, 0, first);
      return changed(opened.state, [opened.effect]);
    }

    case 'submitSheet': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status !== 'OPEN') return fail('ROUND_NOT_OPEN');
      const participant = state.participants.find((p) => p.id === command.participantId);
      if (!participant) return fail('UNKNOWN_PARTICIPANT');
      if (participant.removed) return fail('PARTICIPANT_REMOVED');
      // Re-submitting replaces the sheet's contents; the machine state is unchanged.
      if (round.submittedBy.includes(participant.id)) return unchanged(state);
      return changed(
        replaceRound(state, { ...round, submittedBy: [...round.submittedBy, participant.id] }),
      );
    }

    case 'reveal': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status === 'REVEALED') return unchanged(state);
      if (round.status !== 'OPEN') return fail('ROUND_NOT_OPEN');
      if (round.submittedBy.length === 0) return fail('NO_SUBMISSIONS');
      if (!command.force && pendingParticipants(state).length > 0) {
        return fail('NOT_ALL_SUBMITTED');
      }
      return changed(replaceRound(state, { ...round, status: 'REVEALED' }));
    }

    case 'reopen': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status === 'OPEN') return unchanged(state);
      if (round.status !== 'REVEALED') return fail('INVALID_STATE');
      return changed(replaceRound(state, { ...round, status: 'OPEN' }));
    }

    case 'nextBeer': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status === 'OPEN') return fail('CURRENT_ROUND_OPEN');
      const next = nextUpBeer(state);
      if (!next) return fail('NO_REMAINING_BEERS');
      const opened = openRound(state, round.index + 1, next);
      return changed(opened.state, [opened.effect]);
    }

    case 'skipUpcoming': {
      if (state.status !== 'IN_PROGRESS') return fail('INVALID_STATE');
      const beer = state.lineup.find((b) => b.id === command.beerId);
      if (!beer) return fail('UNKNOWN_BEER');
      if (beer.skipped) return unchanged(state);
      if (!remainingBeers(state).some((b) => b.id === beer.id)) return fail('BEER_NOT_UPCOMING');
      return changed({
        ...state,
        lineup: state.lineup.map((b) => (b.id === beer.id ? { ...b, skipped: true } : b)),
      });
    }

    case 'skipCurrent': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status === 'SKIPPED') return unchanged(state);
      const effects: Effect[] = [{ type: 'discardSheets', roundIndex: round.index }];
      let next = replaceRound(state, { ...round, status: 'SKIPPED', submittedBy: [] });
      next = {
        ...next,
        lineup: next.lineup.map((b) => (b.id === round.beerId ? { ...b, skipped: true } : b)),
      };
      // Auto-advance; with nothing left, final results become available instead.
      const upcoming = nextUpBeer(next);
      if (upcoming) {
        const opened = openRound(next, round.index + 1, upcoming);
        next = opened.state;
        effects.push(opened.effect);
      }
      return changed(next, effects);
    }

    case 'endTasting': {
      const round = currentRoundFor(state, command.roundIndex);
      if (typeof round === 'string') return fail(round);
      if (round.status === 'OPEN') return fail('CURRENT_ROUND_OPEN');
      const remaining = new Set(remainingBeers(state).map((b) => b.id));
      if (remaining.size === 0) return unchanged(state);
      return changed({
        ...state,
        lineup: state.lineup.map((b) => (remaining.has(b.id) ? { ...b, skipped: true } : b)),
      });
    }

    case 'revealFinal': {
      if (state.status === 'FINISHED') return unchanged(state);
      if (state.status !== 'IN_PROGRESS') return fail('INVALID_STATE');
      if (currentRound(state)?.status === 'OPEN') return fail('CURRENT_ROUND_OPEN');
      if (remainingBeers(state).length > 0) return fail('BEERS_REMAINING');
      return changed({ ...state, status: 'FINISHED' });
    }
  }
}
