import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';

const env = loadEnv();
const { pool } = createDatabaseClient(env.DATABASE_URL);
const app = await buildApp({
  pool,
  logLevel: env.LOG_LEVEL,
  isProduction: env.NODE_ENV === 'production',
  allowedOrigin: env.WEB_ORIGIN,
});

const shutdown = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
} catch (error) {
  app.log.fatal({ err: error }, 'Failed to start API server');
  await pool.end();
  process.exit(1);
}
