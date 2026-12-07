import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db/client.ts';
import { startCatalogSync } from './catalog/sync.ts';
import { startBackupJob } from './jobs/backup.ts';
import { startCleanupJob } from './jobs/cleanup.ts';

const config = loadConfig();
const db = openDb(config.databasePath, config.migrationsPath);
const app = await buildApp({ config, db });
const stopCleanup = startCleanupJob(db, app.log);
const stopCatalogSync = config.catalogSync ? startCatalogSync(db, app.log) : () => {};
const stopBackups = config.backupDir ? startBackupJob(db, config.backupDir, app.log) : () => {};
app.addHook('onClose', async () => {
  stopCleanup();
  stopCatalogSync();
  stopBackups();
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  try {
    await app.close();
  } finally {
    db.$client.close();
    process.exit(0);
  }
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.error({ err }, 'failed to start');
  db.$client.close();
  process.exit(1);
}
