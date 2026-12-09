import { describe, expect, it } from 'vitest';
import { commandSchemas, isHostCommand } from './commands.ts';
import {
  beerInputSchema,
  createRoomInputSchema,
  criteriaInputSchema,
  joinInputSchema,
  scoreSheetInputSchema,
  validateSheetScores,
  VALIDATION_CODES,
} from './schemas.ts';

const template = [
  { name: 'Útlit', weight: 10 },
  { name: 'Ilmur', weight: 25 },
  { name: 'Bragð', weight: 40 },
  { name: 'Munnáferð', weight: 10 },
  { name: 'Heildarmat', weight: 15 },
];

function messages(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues.map((i) => i.message) ?? [];
}

describe('criteriaInputSchema', () => {
  it('accepts the default template', () => {
    expect(criteriaInputSchema.safeParse(template).success).toBe(true);
  });

  it('requires weights to sum to exactly 100', () => {
    const under = template.map((c, i) => (i === 4 ? { ...c, weight: 10 } : c));
    expect(messages(criteriaInputSchema.safeParse(under))).toContain(
      VALIDATION_CODES.weightsMustSumTo100,
    );
    const over = template.map((c, i) => (i === 4 ? { ...c, weight: 20 } : c));
    expect(messages(criteriaInputSchema.safeParse(over))).toContain(
      VALIDATION_CODES.weightsMustSumTo100,
    );
  });

  it('rejects duplicate names, ignoring case and surrounding spaces', () => {
    const result = criteriaInputSchema.safeParse([
      { name: 'Bragð', weight: 50 },
      { name: ' bragð ', weight: 50 },
    ]);
    expect(messages(result)).toEqual([VALIDATION_CODES.duplicateCriterionName]);
    expect(result.error?.issues[0]?.path).toEqual([1, 'name']);
  });

  it('enforces 1–10 criteria, integer weights from 1 and names up to 40 chars', () => {
    expect(criteriaInputSchema.safeParse([]).success).toBe(false);
    // Eleven otherwise-valid criteria (10 + 9×10 = 100): only the count is wrong.
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      name: `c${i}`,
      weight: i === 0 ? 10 : 9,
    }));
    const tooMany = criteriaInputSchema.safeParse(eleven);
    expect(tooMany.success).toBe(false);
    expect(tooMany.error?.issues.map((i) => i.code)).toEqual(['too_big']);
    expect(
      criteriaInputSchema.safeParse([
        { name: 'A', weight: 99.5 },
        { name: 'B', weight: 0.5 },
      ]).success,
    ).toBe(false);
    expect(criteriaInputSchema.safeParse([{ name: 'x'.repeat(41), weight: 100 }]).success).toBe(
      false,
    );
    expect(criteriaInputSchema.safeParse([{ name: '   ', weight: 100 }]).success).toBe(false);
  });
});

describe('beerInputSchema', () => {
  it('normalises optional fields to null', () => {
    const beer = beerInputSchema.parse({ source: 'MANUAL', name: ' Heimabrugg ', brewery: '  ' });
    expect(beer).toEqual({
      source: 'MANUAL',
      externalId: null,
      name: 'Heimabrugg',
      brewery: null,
      style: null,
      abv: null,
      volumeMl: null,
      country: null,
      ibu: null,
      description: null,
      imageUrl: null,
    });
  });

  it('requires an external id for catalog beers', () => {
    expect(beerInputSchema.safeParse({ source: 'VINBUDIN', name: 'Lava' }).success).toBe(false);
    expect(
      beerInputSchema.safeParse({ source: 'VINBUDIN', name: 'Lava', externalId: '12345' }).success,
    ).toBe(true);
  });

  it('only accepts http(s) image URLs', () => {
    const base = { source: 'MANUAL', name: 'X' };
    expect(
      beerInputSchema.safeParse({ ...base, imageUrl: 'https://example.com/a.jpg' }).success,
    ).toBe(true);
    expect(beerInputSchema.safeParse({ ...base, imageUrl: 'javascript:alert(1)' }).success).toBe(
      false,
    );
  });
});

describe('createRoomInputSchema', () => {
  const valid = {
    name: 'Jólabjórsmökkun 2026',
    password: 'skal26',
    beers: [
      { source: 'VINBUDIN', externalId: '28304', name: 'Lava' },
      { source: 'MANUAL', name: 'Heimabrugg' },
    ],
    criteria: template,
    orderMode: 'RANDOM',
    theme: 'STANDARD',
  };

  it('accepts a complete room', () => {
    expect(createRoomInputSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects the same catalog beer twice but allows duplicate manual entries', () => {
    const dupCatalog = { ...valid, beers: [valid.beers[0], valid.beers[0]] };
    expect(messages(createRoomInputSchema.safeParse(dupCatalog))).toContain(
      VALIDATION_CODES.duplicateCatalogBeer,
    );
    const dupManual = { ...valid, beers: [valid.beers[1], valid.beers[1]] };
    expect(createRoomInputSchema.safeParse(dupManual).success).toBe(true);
  });

  it('enforces password length and beer count', () => {
    expect(createRoomInputSchema.safeParse({ ...valid, password: 'abc' }).success).toBe(false);
    expect(createRoomInputSchema.safeParse({ ...valid, beers: [] }).success).toBe(false);
    const many = Array.from({ length: 31 }, (_, i) => ({ source: 'MANUAL', name: `B${i}` }));
    expect(createRoomInputSchema.safeParse({ ...valid, beers: many }).success).toBe(false);
  });
});

describe('joinInputSchema', () => {
  it('trims display names and limits them to 24 chars', () => {
    expect(joinInputSchema.parse({ password: 'x', displayName: '  Védís ' }).displayName).toBe(
      'Védís',
    );
    expect(joinInputSchema.safeParse({ password: 'x', displayName: 'x'.repeat(25) }).success).toBe(
      false,
    );
    expect(joinInputSchema.safeParse({ password: 'x', displayName: '  ' }).success).toBe(false);
  });
});

describe('scoreSheetInputSchema', () => {
  it('accepts valid scores and an optional note', () => {
    const sheet = scoreSheetInputSchema.parse({ roundIndex: 2, scores: { taste: 8.5 } });
    expect(sheet.note).toBeNull();
    expect(
      scoreSheetInputSchema.parse({ roundIndex: 0, scores: {}, note: ' Grapefruit ' }).note,
    ).toBe('Grapefruit');
  });

  it('rejects off-scale values and long notes', () => {
    expect(
      scoreSheetInputSchema.safeParse({ roundIndex: 0, scores: { taste: 7.25 } }).success,
    ).toBe(false);
    expect(scoreSheetInputSchema.safeParse({ roundIndex: 0, scores: { taste: 11 } }).success).toBe(
      false,
    );
    expect(
      scoreSheetInputSchema.safeParse({ roundIndex: 0, scores: {}, note: 'x'.repeat(81) }).success,
    ).toBe(false);
  });
});

describe('validateSheetScores', () => {
  const ids = ['aroma', 'taste'];

  it('passes a complete sheet', () => {
    expect(validateSheetScores({ aroma: 7, taste: 8.5 }, ids)).toEqual([]);
  });

  it('reports missing, invalid and unknown criteria', () => {
    expect(validateSheetScores({ taste: 0.5, extra: 5 }, ids)).toEqual([
      { code: VALIDATION_CODES.missingScore, criterionId: 'aroma' },
      { code: VALIDATION_CODES.invalidScore, criterionId: 'taste' },
      { code: VALIDATION_CODES.unknownCriterion, criterionId: 'extra' },
    ]);
  });
});

describe('command schemas', () => {
  it('validates host command payloads', () => {
    expect(commandSchemas['host:reveal'].safeParse({ roundIndex: 0, force: false }).success).toBe(
      true,
    );
    expect(commandSchemas['host:reveal'].safeParse({ roundIndex: -1, force: false }).success).toBe(
      false,
    );
    expect(commandSchemas['host:createPairingCode'].safeParse({ purpose: 'RELINK' }).success).toBe(
      false,
    );
    expect(
      commandSchemas['host:createPairingCode'].safeParse({ purpose: 'RELINK', participantId: 'p1' })
        .success,
    ).toBe(true);
  });

  it('distinguishes host and taster commands', () => {
    expect(isHostCommand('host:nextBeer')).toBe(true);
    expect(isHostCommand('taster:submitSheet')).toBe(false);
    expect(isHostCommand('toString')).toBe(false);
  });
});
