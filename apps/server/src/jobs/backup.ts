import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/client.ts';

const FILE_PATTERN = /^beer-tasting-(\d{4}-\d{2}-\d{2})\.db$/;

export function backupFileName(now: Date): string {
  return `beer-tasting-${now.toISOString().slice(0, 10)}.db`;
}

/**
 * Nightly snapshot of the whole database (DESIGN.md §13.2): one consistent
 * copy per UTC day via `VACUUM INTO`, keeping the newest `keep` copies.
 * Safe to run often: an existing copy for today is left alone.
 */
export function runBackup(
  db: Db,
  dir: string,
  now: Date,
  keep = 7,
): { created: string | null; removed: string[] } {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, backupFileName(now));
  let created: string | null = null;
  if (!fs.existsSync(file)) {
    db.$client.prepare('VACUUM INTO ?').run(file);
    created = file;
  }
  const backups = fs
    .readdirSync(dir)
    .filter((name) => FILE_PATTERN.test(name))
    .sort()
    .reverse();
  const removed = backups.slice(keep).map((name) => path.join(dir, name));
  for (const old of removed) fs.rmSync(old, { force: true });
  return { created, removed };
}

/** Checks hourly whether today's backup exists. Returns a stop function. */
export function startBackupJob(
  db: Db,
  dir: string,
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void },
  intervalMs = 60 * 60 * 1000,
): () => void {
  const tick = () => {
    try {
      const result = runBackup(db, dir, new Date());
      if (result.created) log.info(result, 'database backed up');
    } catch (err) {
      log.error({ err }, 'backup failed');
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
