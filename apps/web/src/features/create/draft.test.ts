import { describe, expect, it } from 'vitest';
import { VALIDATION_CODES } from '@beer/shared';
import {
  criteriaIssues,
  emptyBeer,
  emptyDraft,
  loadDraft,
  moveItem,
  parseDecimal,
  parseDraft,
  parseDraftUpdate,
  parseWholeNumber,
  saveDraft,
  stepIsValid,
  weightTotal,
  withEvenWeights,
  type CreateDraft,
} from './draft.ts';

const names = (k: string) => k.toUpperCase();

function validDraft(): CreateDraft {
  return {
    ...emptyDraft(names),
    name: 'Jólabjór',
    password: 'skal26',
    beers: [{ ...emptyBeer(), name: 'Lava', abv: '9,4', volumeMl: '330' }],
  };
}

describe('number parsing', () => {
  it('accepts a decimal comma or point', () => {
    expect(parseDecimal('5,9')).toBe(5.9);
    expect(parseDecimal(' 5.9 ')).toBe(5.9);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('5,9%')).toBeNaN();
    expect(parseDecimal('-1')).toBeNaN();
  });

  it('parses whole numbers only', () => {
    expect(parseWholeNumber('330')).toBe(330);
    expect(parseWholeNumber('')).toBeNull();
    expect(parseWholeNumber('33.5')).toBeNaN();
  });
});

describe('list helpers', () => {
  it('moves items within bounds', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 3)).toEqual(['a', 'b', 'c']);
  });

  it('distributes weights evenly and totals typed weights', () => {
    const criteria = withEvenWeights(emptyDraft(names).criteria.slice(0, 3));
    expect(criteria.map((c) => c.weight)).toEqual(['34', '33', '33']);
    expect(weightTotal(criteria)).toBe(100);
    expect(weightTotal([{ key: 'x', name: 'x', weight: 'abc' }])).toBe(0);
  });
});

describe('step validation', () => {
  it('starts with the template, which is already a valid scoring scheme', () => {
    const draft = emptyDraft(names);
    expect(draft.criteria.map((c) => [c.name, c.weight])).toEqual([
      ['APPEARANCE', '10'],
      ['AROMA', '25'],
      ['TASTE', '40'],
      ['MOUTHFEEL', '10'],
      ['OVERALL', '15'],
    ]);
    expect(stepIsValid('scoring', draft)).toBe(true);
    expect(stepIsValid('details', draft)).toBe(false);
    expect(stepIsValid('beers', draft)).toBe(false);
  });

  it('reports shared-schema issues for criteria', () => {
    const draft = emptyDraft(names);
    draft.criteria[4]!.weight = '10';
    expect(stepIsValid('scoring', draft)).toBe(false);
    expect(criteriaIssues(draft.criteria)).toEqual([VALIDATION_CODES.weightsMustSumTo100]);
  });

  it('converts a valid draft into a CreateRoomInput', () => {
    const input = parseDraft(validDraft());
    expect(input).toMatchObject({
      name: 'Jólabjór',
      orderMode: 'MANUAL',
      beers: [{ source: 'MANUAL', name: 'Lava', abv: 9.4, volumeMl: 330, brewery: null }],
    });
    expect(stepIsValid('order', validDraft())).toBe(true);
  });
});

describe('editing', () => {
  it('keeps the current password when the field is empty', () => {
    const draft = validDraft();
    expect(parseDraftUpdate({ ...draft, password: '' })).not.toHaveProperty('password');
    expect(parseDraftUpdate({ ...draft, password: 'nytt' })).toMatchObject({ password: 'nytt' });
    expect(parseDraftUpdate({ ...draft, password: 'abc' })).toBeNull();
    expect(stepIsValid('details', { ...draft, password: '' }, 'edit')).toBe(true);
    expect(stepIsValid('details', { ...draft, password: '' }, 'create')).toBe(false);
  });
});

describe('persistence', () => {
  it('round-trips and clears the draft', () => {
    saveDraft(validDraft());
    expect(loadDraft()?.name).toBe('Jólabjór');
    saveDraft(null);
    expect(loadDraft()).toBeNull();
  });
});
