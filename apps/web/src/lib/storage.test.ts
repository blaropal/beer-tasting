import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearCredential,
  forgetTasting,
  getCredentials,
  getStoredLocale,
  listMyTastings,
  rememberTasting,
  setCredential,
  setStoredLocale,
} from './storage.ts';

const base = { code: 'K7QF2M', name: 'Jólabjórsmökkun', status: 'LOBBY' as const };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('locale', () => {
  it('round-trips a supported locale', () => {
    expect(getStoredLocale()).toBeNull();
    setStoredLocale('en');
    expect(getStoredLocale()).toBe('en');
  });

  it('ignores unsupported stored values', () => {
    localStorage.setItem('beer-tasting:locale', 'de');
    expect(getStoredLocale()).toBeNull();
  });
});

describe('credentials', () => {
  it('stores each kind per room and clears them independently', () => {
    setCredential('K7QF2M', 'participant', 'p-token');
    setCredential('K7QF2M', 'remote', 'r-token');
    setCredential('ABCDEF', 'host', 'h-token');

    expect(getCredentials('K7QF2M')).toEqual({ participant: 'p-token', remote: 'r-token' });
    expect(getCredentials('ABCDEF')).toEqual({ host: 'h-token' });

    clearCredential('K7QF2M', 'remote');
    expect(getCredentials('K7QF2M')).toEqual({ participant: 'p-token' });
    clearCredential('K7QF2M', 'participant');
    expect(localStorage.getItem('beer-tasting:credentials:K7QF2M')).toBeNull();
  });

  it('treats corrupt data as empty', () => {
    localStorage.setItem('beer-tasting:credentials:K7QF2M', '{not json');
    expect(getCredentials('K7QF2M')).toEqual({});
  });
});

describe('my tastings', () => {
  it('starts empty', () => {
    expect(listMyTastings()).toEqual([]);
  });

  it('accumulates roles and updates status for the same room', () => {
    rememberTasting({ ...base, role: 'taster' }, new Date('2026-12-07T18:00:00Z'));
    rememberTasting(
      { ...base, status: 'IN_PROGRESS', role: 'remote' },
      new Date('2026-12-07T19:00:00Z'),
    );
    rememberTasting({ ...base, status: 'IN_PROGRESS', role: 'taster' });

    const [only, ...rest] = listMyTastings();
    expect(rest).toEqual([]);
    expect(only).toMatchObject({
      code: 'K7QF2M',
      status: 'IN_PROGRESS',
      roles: ['taster', 'remote'],
    });
  });

  it('lists the most recently updated first and can forget a room', () => {
    rememberTasting({ ...base, code: 'AAAAAA', role: 'host' }, new Date('2026-10-12T20:00:00Z'));
    rememberTasting({ ...base, code: 'BBBBBB', role: 'taster' }, new Date('2026-12-07T20:00:00Z'));
    expect(listMyTastings().map((t) => t.code)).toEqual(['BBBBBB', 'AAAAAA']);

    forgetTasting('BBBBBB');
    expect(listMyTastings().map((t) => t.code)).toEqual(['AAAAAA']);
  });

  it('drops invalid entries but keeps valid ones', () => {
    localStorage.setItem(
      'beer-tasting:my-tastings',
      JSON.stringify([
        { code: 'nope', name: 'x', status: 'LOBBY', roles: [], updatedAt: '2026-01-01' },
        { ...base, roles: ['host'], updatedAt: '2026-12-07T18:00:00.000Z' },
      ]),
    );
    expect(listMyTastings().map((t) => t.code)).toEqual(['K7QF2M']);
  });
});

describe('when storage throws', () => {
  it('reads as empty and swallows writes', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(getStoredLocale()).toBeNull();
    expect(listMyTastings()).toEqual([]);
    expect(() => setStoredLocale('en')).not.toThrow();
    expect(() => rememberTasting({ ...base, role: 'host' })).not.toThrow();
  });
});
