import { describe, expect, it } from 'vitest';
import en from './en.json';
import is from './is.json';

function keyPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('translations', () => {
  it('is.json and en.json have identical keys', () => {
    expect(keyPaths(en).sort()).toEqual(keyPaths(is).sort());
  });

  it('has no empty strings', () => {
    for (const [name, dict] of Object.entries({ is, en })) {
      const empty = keyPaths(dict).filter((path) => {
        const leaf = path
          .split('.')
          .reduce<unknown>((node, k) => (node as Record<string, unknown>)[k], dict);
        return typeof leaf !== 'string' || leaf.trim() === '';
      });
      expect(empty, name).toEqual([]);
    }
  });
});
