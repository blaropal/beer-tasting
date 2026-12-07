import { describe, expect, it } from 'vitest';
import { formatScore } from './format.ts';

describe('formatScore', () => {
  it('uses a decimal comma in Icelandic', () => {
    expect(formatScore(7.775, 'is')).toBe('7,78');
  });

  it('uses a decimal point in English', () => {
    expect(formatScore(8, 'en')).toBe('8.00');
  });
});
