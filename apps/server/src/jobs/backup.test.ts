import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { createRoom } from '../test/sockets.ts';
import { backupFileName, runBackup } from './backup.ts';

let t: TestApp;
let dir: string;
beforeEach(async () => {
  t = await createTestApp();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beer-backup-'));
});
afterEach(async () => {
  await t.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('runBackup', () => {
  it('writes one readable copy per day', async () => {
    const { code } = await createRoom(t);
    const now = new Date('2026-12-07T03:00:00Z');
    const first = runBackup(t.db, dir, now);
    expect(first.created).toBe(path.join(dir, 'beer-tasting-2026-12-07.db'));
    expect(runBackup(t.db, dir, now).created).toBeNull();

    const copy = new Database(first.created!, { readonly: true });
    expect(copy.prepare('SELECT code FROM rooms').all()).toEqual([{ code }]);
    copy.close();
  });

  it('keeps only the newest copies', () => {
    for (let day = 1; day <= 9; day++) {
      runBackup(t.db, dir, new Date(Date.UTC(2026, 11, day, 3)), 7);
    }
    const files = fs.readdirSync(dir).sort();
    expect(files).toHaveLength(7);
    expect(files[0]).toBe(backupFileName(new Date(Date.UTC(2026, 11, 3))));
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'kept');
    runBackup(t.db, dir, new Date(Date.UTC(2026, 11, 10, 3)), 7);
    expect(fs.existsSync(path.join(dir, 'notes.txt'))).toBe(true);
  });
});
