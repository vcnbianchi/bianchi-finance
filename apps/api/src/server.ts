import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';
import { cleanupAbandonedImportBatches } from './modules/documents/importBatchService.js';
import { createS3FileStorageFromEnv } from './modules/documents/s3FileStorage.js';

const ABANDONED_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours (DP-03)

const env = loadEnv();
const { pool, db } = createDatabaseClient(env.DATABASE_URL);
const fileStorage = createS3FileStorageFromEnv(env);

const app = await buildApp({
  pool,
  fileStorage,
  logLevel: env.LOG_LEVEL,
  isProduction: env.NODE_ENV === 'production',
  allowedOrigin: env.WEB_ORIGIN,
  authRateLimitMax: env.NODE_ENV === 'test' ? 100 : undefined,
});

const runAbandonedCleanup = () => {
  void cleanupAbandonedImportBatches({ db, fileStorage }).catch((error) => {
    app.log.warn({ err: error }, 'Abandoned import batch cleanup failed');
  });
};

const cleanupTimer = setInterval(runAbandonedCleanup, ABANDONED_CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

const shutdown = async () => {
  clearInterval(cleanupTimer);
  await app.close();
  fileStorage.destroy();
  await pool.end();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
  runAbandonedCleanup();
} catch (error) {
  clearInterval(cleanupTimer);
  app.log.fatal({ err: error }, 'Failed to start API server');
  fileStorage.destroy();
  await pool.end();
  process.exit(1);
}
