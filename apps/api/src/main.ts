import 'reflect-metadata';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';
import { CleanupAbandonedImportBatchesUseCase } from './modules/import-batches/index.js';

const ABANDONED_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours (DP-03)

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const { pool } = createDatabaseClient(env.DATABASE_URL);

  const app = await buildApp({
    pool,
    logLevel: env.LOG_LEVEL,
    isProduction: env.NODE_ENV === 'production',
    allowedOrigin: env.WEB_ORIGIN,
    authRateLimitMax: env.NODE_ENV === 'test' ? 100 : undefined,
  });

  const cleanupAbandoned = app.get(CleanupAbandonedImportBatchesUseCase);
  const runAbandonedCleanup = () => {
    void cleanupAbandoned.execute().catch((error) => {
      app.log.warn({ err: error }, 'Abandoned import batch cleanup failed');
    });
  };

  const cleanupTimer = setInterval(runAbandonedCleanup, ABANDONED_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await app.listen(env.API_PORT, env.API_HOST);
    runAbandonedCleanup();
  } catch (error) {
    clearInterval(cleanupTimer);
    app.log.fatal({ err: error }, 'Failed to start Bianchi Finance NestJS API');
    await app.close();
    await pool.end();
    process.exit(1);
  }
}

void bootstrap();
