import type {
  BeerView,
  CriterionView,
  HostSnapshot,
  ParticipantView,
  RoomInfo,
  TasterSnapshot,
} from '@beer/shared';

export const room = (overrides: Partial<RoomInfo> = {}): RoomInfo => ({
  code: 'K7QF2M',
  name: 'Jólabjórsmökkun 2026',
  status: 'LOBBY',
  orderMode: 'MANUAL',
  createdAt: '2026-12-07T18:00:00.000Z',
  sharedComments: true,
  ...overrides,
});

export const criteria: CriterionView[] = [
  { id: 'c-appearance', name: 'Útlit', weight: 10, position: 0 },
  { id: 'c-aroma', name: 'Ilmur', weight: 25, position: 1 },
  { id: 'c-taste', name: 'Bragð', weight: 40, position: 2 },
  { id: 'c-mouthfeel', name: 'Munnfylli', weight: 10, position: 3 },
  { id: 'c-overall', name: 'Heildarmat', weight: 15, position: 4 },
];

export const beer = (overrides: Partial<BeerView> = {}): BeerView => ({
  id: 'b-lava',
  source: 'MANUAL',
  externalId: null,
  name: 'Lava',
  brewery: 'Ölvisholt Brugghús',
  style: 'Imperial Stout',
  abv: 9.4,
  volumeMl: 330,
  country: 'Ísland',
  ibu: null,
  description: null,
  imageUrl: null,
  configPosition: 0,
  tastingPosition: null,
  skipped: false,
  ...overrides,
});

export const participant = (overrides: Partial<ParticipantView> = {}): ParticipantView => ({
  id: 'p-jon',
  displayName: 'Jón',
  online: true,
  removed: false,
  joinedAt: '2026-12-07T18:05:00.000Z',
  ...overrides,
});

export const hostSnapshot = (overrides: Partial<HostSnapshot> = {}): HostSnapshot => ({
  role: 'host',
  room: room(),
  criteria,
  beers: [beer(), beer({ id: 'b-ulfur', name: 'Úlfur IPA', configPosition: 1 })],
  participants: [],
  tasting: null,
  results: null,
  remotes: [],
  ...overrides,
});

export const tasterSnapshot = (overrides: Partial<TasterSnapshot> = {}): TasterSnapshot => ({
  role: 'taster',
  room: room(),
  me: { id: 'p-sigga', displayName: 'Sigga', removed: false },
  criteria,
  round: null,
  progress: null,
  final: null,
  ...overrides,
});

const beers3 = [
  beer({ tastingPosition: 0 }),
  beer({
    id: 'b-ulfur',
    name: 'Úlfur IPA',
    brewery: 'Borg Brugghús',
    configPosition: 1,
    tastingPosition: 1,
  }),
  beer({
    id: 'b-einstok',
    name: 'Einstök White Ale',
    brewery: 'Einstök',
    configPosition: 2,
    tastingPosition: 2,
  }),
];

const tasters3 = [
  participant(),
  participant({ id: 'p-sigga', displayName: 'Sigga', online: false }),
  participant({ id: 'p-ari', displayName: 'Ari' }),
];

/** A host snapshot with round 0 (Lava) open and Jón's sheet in. */
export const hostRoundOpen = (overrides: Partial<NonNullable<HostSnapshot['tasting']>> = {}) =>
  hostSnapshot({
    room: room({ status: 'IN_PROGRESS' }),
    beers: beers3,
    participants: tasters3,
    tasting: {
      round: {
        index: 0,
        status: 'OPEN',
        beerId: 'b-lava',
        submittedBy: ['p-jon'],
        reopened: false,
        result: null,
      },
      progress: { position: 1, total: 3 },
      nextUpBeerId: 'b-ulfur',
      remainingCount: 2,
      allSubmitted: false,
      canRevealFinal: false,
      ...overrides,
    },
  });

const all = (v: number) => Object.fromEntries(criteria.map((c) => [c.id, v]));

/** Round 0 revealed: Jón 8 everywhere, Sigga 7 everywhere, Ari missing. */
export const hostRoundRevealed = (overrides: Partial<NonNullable<HostSnapshot['tasting']>> = {}) =>
  hostRoundOpen({
    round: {
      index: 0,
      status: 'REVEALED',
      beerId: 'b-lava',
      submittedBy: ['p-jon', 'p-sigga'],
      reopened: false,
      result: {
        score: 7.5,
        criterionAverages: all(7.5),
        sheetCount: 2,
        sheets: [
          { participantId: 'p-jon', scores: all(8), total: 8, comment: 'Christmas in a glass' },
          { participantId: 'p-sigga', scores: all(7), total: 7, comment: null },
        ],
      },
    },
    ...overrides,
  });

export const tasterRoundOpen = (overrides: Partial<NonNullable<TasterSnapshot['round']>> = {}) =>
  tasterSnapshot({
    room: room({ status: 'IN_PROGRESS' }),
    progress: { position: 1, total: 3 },
    round: {
      index: 0,
      status: 'OPEN',
      beer: beer({ tastingPosition: 0 }),
      reopened: false,
      mySheet: null,
      result: null,
      ...overrides,
    },
  });

export const allScores = all;
