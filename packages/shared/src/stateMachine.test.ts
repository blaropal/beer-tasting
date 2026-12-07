import { describe, expect, it } from 'vitest';
import { MAX_PARTICIPANTS } from './schemas.ts';
import {
  allSubmitted,
  canRevealFinal,
  currentRound,
  nextUpBeer,
  pendingParticipants,
  remainingBeers,
  transition,
  type RoomCommand,
  type RoomMachineState,
  type TransitionContext,
  type TransitionError,
} from './stateMachine.ts';

// --- Helpers -------------------------------------------------------------------

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function lobby(overrides: Partial<RoomMachineState> = {}): RoomMachineState {
  return deepFreeze({
    status: 'LOBBY',
    orderMode: 'MANUAL',
    lineup: ['a', 'b', 'c', 'd'].map((id) => ({ id, skipped: false })),
    rounds: [],
    currentRoundIndex: null,
    participants: ['jon', 'sigga', 'ari'].map((id) => ({ id, removed: false })),
    ...overrides,
  });
}

/** Applies commands that must all succeed; returns the final (frozen) state. */
function run(
  state: RoomMachineState,
  commands: RoomCommand[],
  ctx?: TransitionContext,
): RoomMachineState {
  return commands.reduce((s, cmd) => {
    const result = transition(s, cmd, ctx);
    if (!result.ok) throw new Error(`${cmd.type} failed: ${result.error}`);
    return deepFreeze(result.state);
  }, state);
}

function expectError(state: RoomMachineState, cmd: RoomCommand, error: TransitionError) {
  expect(transition(state, cmd)).toEqual({ ok: false, error });
}

function expectUnchanged(state: RoomMachineState, cmd: RoomCommand) {
  const result = transition(state, cmd);
  expect(result).toMatchObject({ ok: true, changed: false, effects: [] });
  if (result.ok) expect(result.state).toBe(state);
}

const submitAll = (roundIndex: number, ids = ['jon', 'sigga', 'ari']): RoomCommand[] =>
  ids.map((participantId) => ({ type: 'submitSheet', participantId, roundIndex }));

const started = () => run(lobby(), [{ type: 'start' }]);
/** Round 0 revealed with everyone's sheets in. */
const revealedRound0 = () =>
  run(started(), [...submitAll(0), { type: 'reveal', roundIndex: 0, force: false }]);

// --- Joining and removing --------------------------------------------------------

describe('join', () => {
  it('adds a participant in the lobby', () => {
    const state = run(lobby(), [{ type: 'join', participantId: 'helga' }]);
    expect(state.participants.map((p) => p.id)).toEqual(['jon', 'sigga', 'ari', 'helga']);
  });

  it('allows late joiners, who are then waited for in the current round', () => {
    const state = run(started(), [{ type: 'join', participantId: 'helga' }, ...submitAll(0)]);
    expect(pendingParticipants(state).map((p) => p.id)).toEqual(['helga']);
    expect(allSubmitted(state)).toBe(false);
  });

  it('rejects duplicates, finished rooms and full rooms', () => {
    expectError(lobby(), { type: 'join', participantId: 'jon' }, 'ALREADY_JOINED');
    expectError(
      lobby({ status: 'FINISHED' }),
      { type: 'join', participantId: 'x' },
      'INVALID_STATE',
    );
    const full = lobby({
      participants: Array.from({ length: MAX_PARTICIPANTS }, (_, i) => ({
        id: `p${i}`,
        removed: false,
      })),
    });
    expectError(full, { type: 'join', participantId: 'one-too-many' }, 'ROOM_FULL');
  });
});

describe('removeParticipant', () => {
  it('stops the room waiting for them but keeps their submitted sheet', () => {
    const state = run(started(), [
      { type: 'submitSheet', participantId: 'ari', roundIndex: 0 },
      { type: 'removeParticipant', participantId: 'ari' },
      ...submitAll(0, ['jon', 'sigga']),
    ]);
    expect(allSubmitted(state)).toBe(true);
    expect(currentRound(state)?.submittedBy).toContain('ari');
    expect(transition(state, { type: 'reveal', roundIndex: 0, force: false }).ok).toBe(true);
  });

  it('is idempotent and rejects unknown participants', () => {
    const state = run(lobby(), [{ type: 'removeParticipant', participantId: 'ari' }]);
    expectUnchanged(state, { type: 'removeParticipant', participantId: 'ari' });
    expectError(
      state,
      { type: 'removeParticipant', participantId: 'nobody' },
      'UNKNOWN_PARTICIPANT',
    );
  });

  it('blocks a removed participant from submitting', () => {
    const state = run(started(), [{ type: 'removeParticipant', participantId: 'ari' }]);
    expectError(
      state,
      { type: 'submitSheet', participantId: 'ari', roundIndex: 0 },
      'PARTICIPANT_REMOVED',
    );
  });
});

// --- Start ---------------------------------------------------------------------

describe('start', () => {
  it('opens round 0 with the first beer in manual order', () => {
    const result = transition(lobby(), { type: 'start' });
    expect(result).toMatchObject({
      ok: true,
      changed: true,
      effects: [{ type: 'roundOpened', roundIndex: 0, beerId: 'a' }],
    });
    if (!result.ok) return;
    expect(result.state.status).toBe('IN_PROGRESS');
    expect(result.state.currentRoundIndex).toBe(0);
    expect(result.state.lineup.map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(currentRound(result.state)).toEqual({
      index: 0,
      beerId: 'a',
      status: 'OPEN',
      submittedBy: [],
    });
  });

  it('shuffles the lineup once, at start, in random mode', () => {
    const reverse = <T>(items: readonly T[]) => [...items].reverse();
    const state = run(lobby({ orderMode: 'RANDOM' }), [{ type: 'start' }], { shuffle: reverse });
    expect(state.lineup.map((b) => b.id)).toEqual(['d', 'c', 'b', 'a']);
    expect(currentRound(state)?.beerId).toBe('d');
    expect(nextUpBeer(state)?.id).toBe('c');
  });

  it('does not shuffle in manual mode', () => {
    const reverse = <T>(items: readonly T[]) => [...items].reverse();
    const state = run(lobby(), [{ type: 'start' }], { shuffle: reverse });
    expect(state.lineup.map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('produces a permutation with the default shuffle', () => {
    const state = run(lobby({ orderMode: 'RANDOM' }), [{ type: 'start' }]);
    expect(state.lineup.map((b) => b.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('needs at least one active taster and one beer', () => {
    const allRemoved = lobby({ participants: [{ id: 'jon', removed: true }] });
    expectError(allRemoved, { type: 'start' }, 'NO_PARTICIPANTS');
    expectError(lobby({ lineup: [] }), { type: 'start' }, 'NO_BEERS');
  });

  it('cannot start twice', () => {
    expectError(started(), { type: 'start' }, 'INVALID_STATE');
  });
});

// --- Submitting and revealing ----------------------------------------------------

describe('submitSheet', () => {
  it('records each participant once; resubmitting is a no-op for the machine', () => {
    const state = run(started(), [{ type: 'submitSheet', participantId: 'jon', roundIndex: 0 }]);
    expect(currentRound(state)?.submittedBy).toEqual(['jon']);
    expectUnchanged(state, { type: 'submitSheet', participantId: 'jon', roundIndex: 0 });
  });

  it('only accepts sheets for the current open round', () => {
    const s = started();
    expectError(s, { type: 'submitSheet', participantId: 'jon', roundIndex: 1 }, 'ROUND_MISMATCH');
    expectError(
      revealedRound0(),
      { type: 'submitSheet', participantId: 'jon', roundIndex: 0 },
      'ROUND_NOT_OPEN',
    );
    expectError(
      lobby(),
      { type: 'submitSheet', participantId: 'jon', roundIndex: 0 },
      'INVALID_STATE',
    );
    expectError(
      s,
      { type: 'submitSheet', participantId: 'nobody', roundIndex: 0 },
      'UNKNOWN_PARTICIPANT',
    );
  });
});

describe('reveal', () => {
  it('needs at least one sheet, even when forced', () => {
    expectError(started(), { type: 'reveal', roundIndex: 0, force: true }, 'NO_SUBMISSIONS');
  });

  it('needs force while someone is missing', () => {
    const partial = run(started(), submitAll(0, ['jon', 'sigga']));
    expect(allSubmitted(partial)).toBe(false);
    expectError(partial, { type: 'reveal', roundIndex: 0, force: false }, 'NOT_ALL_SUBMITTED');

    const forced = run(partial, [{ type: 'reveal', roundIndex: 0, force: true }]);
    expect(currentRound(forced)?.status).toBe('REVEALED');
  });

  it('reveals without force once everyone is in', () => {
    const allIn = run(started(), submitAll(0));
    expect(allSubmitted(allIn)).toBe(true);
    const state = run(allIn, [{ type: 'reveal', roundIndex: 0, force: false }]);
    expect(currentRound(state)?.status).toBe('REVEALED');
  });

  it('is idempotent for the same round and rejects other rounds', () => {
    const state = revealedRound0();
    expectUnchanged(state, { type: 'reveal', roundIndex: 0, force: false });
    expectError(state, { type: 'reveal', roundIndex: 1, force: true }, 'ROUND_MISMATCH');
  });
});

describe('reopen', () => {
  it('reopens the current round keeping its sheets, then reveals again', () => {
    const reopened = run(revealedRound0(), [{ type: 'reopen', roundIndex: 0 }]);
    expect(currentRound(reopened)).toMatchObject({
      status: 'OPEN',
      submittedBy: ['jon', 'sigga', 'ari'],
    });
    expectUnchanged(reopened, { type: 'reopen', roundIndex: 0 });

    const again = run(reopened, [{ type: 'reveal', roundIndex: 0, force: false }]);
    expect(currentRound(again)?.status).toBe('REVEALED');
  });

  it('cannot reopen an earlier round', () => {
    const state = run(revealedRound0(), [{ type: 'nextBeer', roundIndex: 0 }]);
    expectError(state, { type: 'reopen', roundIndex: 0 }, 'ROUND_MISMATCH');
  });
});

// --- Moving on -------------------------------------------------------------------

describe('nextBeer', () => {
  it('opens the next beer as a new round', () => {
    const result = transition(revealedRound0(), { type: 'nextBeer', roundIndex: 0 });
    expect(result).toMatchObject({
      ok: true,
      effects: [{ type: 'roundOpened', roundIndex: 1, beerId: 'b' }],
    });
    if (result.ok) expect(currentRound(result.state)).toMatchObject({ index: 1, beerId: 'b' });
  });

  it('rejects a stale retry instead of skipping a beer', () => {
    const state = run(revealedRound0(), [{ type: 'nextBeer', roundIndex: 0 }]);
    expectError(state, { type: 'nextBeer', roundIndex: 0 }, 'ROUND_MISMATCH');
    expect(currentRound(state)?.beerId).toBe('b');
  });

  it('cannot leave an open round', () => {
    expectError(started(), { type: 'nextBeer', roundIndex: 0 }, 'CURRENT_ROUND_OPEN');
  });

  it('fails when no beers remain', () => {
    const last = run(lobby({ lineup: [{ id: 'a', skipped: false }] }), [
      { type: 'start' },
      ...submitAll(0),
      { type: 'reveal', roundIndex: 0, force: false },
    ]);
    expectError(last, { type: 'nextBeer', roundIndex: 0 }, 'NO_REMAINING_BEERS');
  });
});

describe('skipUpcoming', () => {
  it('removes a beer from the remaining lineup', () => {
    const state = run(started(), [{ type: 'skipUpcoming', beerId: 'b' }]);
    expect(remainingBeers(state).map((b) => b.id)).toEqual(['c', 'd']);
    expect(nextUpBeer(state)?.id).toBe('c');

    const next = run(state, [
      ...submitAll(0),
      { type: 'reveal', roundIndex: 0, force: false },
      { type: 'nextBeer', roundIndex: 0 },
    ]);
    expect(currentRound(next)?.beerId).toBe('c');
  });

  it('only skips beers that are still upcoming', () => {
    const s = started();
    expectError(s, { type: 'skipUpcoming', beerId: 'a' }, 'BEER_NOT_UPCOMING');
    expectError(s, { type: 'skipUpcoming', beerId: 'zzz' }, 'UNKNOWN_BEER');
    expectError(lobby(), { type: 'skipUpcoming', beerId: 'b' }, 'INVALID_STATE');
    expectUnchanged(run(s, [{ type: 'skipUpcoming', beerId: 'b' }]), {
      type: 'skipUpcoming',
      beerId: 'b',
    });
  });
});

describe('skipCurrent', () => {
  it('discards an open round and opens the next beer', () => {
    const partial = run(started(), submitAll(0, ['jon']));
    const result = transition(partial, { type: 'skipCurrent', roundIndex: 0 });
    expect(result).toMatchObject({
      ok: true,
      effects: [
        { type: 'discardSheets', roundIndex: 0 },
        { type: 'roundOpened', roundIndex: 1, beerId: 'b' },
      ],
    });
    if (!result.ok) return;
    expect(result.state.rounds[0]).toMatchObject({ status: 'SKIPPED', submittedBy: [] });
    expect(result.state.lineup.find((b) => b.id === 'a')?.skipped).toBe(true);
  });

  it('can skip a revealed round', () => {
    const state = run(revealedRound0(), [{ type: 'skipCurrent', roundIndex: 0 }]);
    expect(state.rounds[0]?.status).toBe('SKIPPED');
    expect(currentRound(state)?.beerId).toBe('b');
  });

  it('makes final results available when the last beer is skipped', () => {
    const state = run(lobby({ lineup: [{ id: 'a', skipped: false }] }), [
      { type: 'start' },
      { type: 'skipCurrent', roundIndex: 0 },
    ]);
    expect(state.currentRoundIndex).toBe(0);
    expect(canRevealFinal(state)).toBe(true);
    expectUnchanged(state, { type: 'skipCurrent', roundIndex: 0 });
  });
});

describe('endTasting', () => {
  it('requires the current round to be revealed or skipped first', () => {
    expectError(started(), { type: 'endTasting', roundIndex: 0 }, 'CURRENT_ROUND_OPEN');
  });

  it('skips every remaining beer so final results can be revealed', () => {
    const state = run(revealedRound0(), [{ type: 'endTasting', roundIndex: 0 }]);
    expect(remainingBeers(state)).toEqual([]);
    expect(state.lineup.filter((b) => b.skipped).map((b) => b.id)).toEqual(['b', 'c', 'd']);
    expect(canRevealFinal(state)).toBe(true);
    expectUnchanged(state, { type: 'endTasting', roundIndex: 0 });
  });
});

describe('revealFinal', () => {
  it('rejects while beers remain or the round is open', () => {
    expectError(revealedRound0(), { type: 'revealFinal' }, 'BEERS_REMAINING');
    const reopened = run(revealedRound0(), [
      { type: 'endTasting', roundIndex: 0 },
      { type: 'reopen', roundIndex: 0 },
    ]);
    expectError(reopened, { type: 'revealFinal' }, 'CURRENT_ROUND_OPEN');
    expectError(lobby(), { type: 'revealFinal' }, 'INVALID_STATE');
  });

  it('finishes the room even if every beer was skipped', () => {
    const state = run(
      lobby({
        lineup: [
          { id: 'a', skipped: false },
          { id: 'b', skipped: false },
        ],
      }),
      [
        { type: 'start' },
        { type: 'skipCurrent', roundIndex: 0 },
        { type: 'skipCurrent', roundIndex: 1 },
        { type: 'revealFinal' },
      ],
    );
    expect(state.status).toBe('FINISHED');
    expect(state.rounds.every((r) => r.status === 'SKIPPED')).toBe(true);
  });

  it('is idempotent once finished and freezes the room', () => {
    const finished = run(revealedRound0(), [
      { type: 'endTasting', roundIndex: 0 },
      { type: 'revealFinal' },
    ]);
    expect(finished.status).toBe('FINISHED');
    expectUnchanged(finished, { type: 'revealFinal' });
    expectError(finished, { type: 'reveal', roundIndex: 0, force: true }, 'INVALID_STATE');
    expectError(finished, { type: 'removeParticipant', participantId: 'jon' }, 'INVALID_STATE');
  });
});

// --- A whole evening ------------------------------------------------------------

describe('full tasting', () => {
  it('runs start → rounds (with force, reopen, skips) → final', () => {
    const state = run(lobby(), [
      { type: 'start' },
      // Beer a: everyone in, revealed, a typo fixed via reopen.
      ...submitAll(0),
      { type: 'reveal', roundIndex: 0, force: false },
      { type: 'reopen', roundIndex: 0 },
      { type: 'submitSheet', participantId: 'jon', roundIndex: 0 },
      { type: 'reveal', roundIndex: 0, force: false },
      // Bottle of c is missing.
      { type: 'skipUpcoming', beerId: 'c' },
      { type: 'nextBeer', roundIndex: 0 },
      // Beer b: Ari wandered off.
      ...submitAll(1, ['jon', 'sigga']),
      { type: 'reveal', roundIndex: 1, force: true },
      { type: 'nextBeer', roundIndex: 1 },
      // Beer d: corked.
      { type: 'skipCurrent', roundIndex: 2 },
      { type: 'revealFinal' },
    ]);

    expect(state.status).toBe('FINISHED');
    expect(state.rounds.map((r) => [r.index, r.beerId, r.status])).toEqual([
      [0, 'a', 'REVEALED'],
      [1, 'b', 'REVEALED'],
      [2, 'd', 'SKIPPED'],
    ]);
    expect(state.rounds[1]?.submittedBy).toEqual(['jon', 'sigga']);
  });
});
