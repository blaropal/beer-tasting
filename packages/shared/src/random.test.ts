import { describe, expect, it } from 'vitest';
import { seededRandom, shuffle } from './random.ts';

describe('shuffle', () => {
  const items = Array.from({ length: 30 }, (_, i) => i);

  it('returns a permutation and leaves the input untouched', () => {
    const copy = [...items];
    const result = shuffle(items, seededRandom(1));
    expect(items).toEqual(copy);
    expect([...result].sort((a, b) => a - b)).toEqual(items);
    expect(result).not.toEqual(items);
  });

  it('is deterministic for a given seed', () => {
    expect(shuffle(items, seededRandom(42))).toEqual(shuffle(items, seededRandom(42)));
    expect(shuffle(items, seededRandom(42))).not.toEqual(shuffle(items, seededRandom(43)));
  });

  it('puts every item first roughly equally often', () => {
    const counts = [0, 0, 0, 0];
    const random = seededRandom(7);
    for (let i = 0; i < 8000; i++) counts[shuffle([0, 1, 2, 3], random)[0] as number]!++;
    for (const c of counts) expect(c).toBeGreaterThan(1800); // expected 2000 each
  });

  it('handles empty and single-item lists', () => {
    expect(shuffle([])).toEqual([]);
    expect(shuffle(['only'])).toEqual(['only']);
  });
});
