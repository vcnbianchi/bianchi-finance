import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';
import { createS3FileStorageFromEnv } from './modules/documents/s3FileStorage.js';

const env = loadEnv();
const { pool } = createDatabaseClient(env.DATABASE_URL);
const fileStorage = createS3FileStorageFromEnv(env);

const app = await buildApp({
  pool,
  fileStorage,
  logLevel: env.LOG_LEVEL,
  isProduction: env.NODE_ENV === 'production',
  allowedOrigin: env.WEB_ORIGIN,
});

const shutdown = async () => {
  await app.close();
  fileStorage.destroy();
  await pool.end();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
} catch (error) {
  app.log.fatal({ err: error }, 'Failed to start API server');
  fileStorage.destroy();
  await pool.end();
  process.exit(1);
}
