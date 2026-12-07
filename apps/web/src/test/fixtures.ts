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
  ...overrides,
});

export const tasterSnapshot = (overrides: Partial<TasterSnapshot> = {}): TasterSnapshot => ({
  role: 'taster',
  room: room(),
  me: { id: 'p-sigga', displayName: 'Sigga', removed: false },
  criteria,
  ...overrides,
});
