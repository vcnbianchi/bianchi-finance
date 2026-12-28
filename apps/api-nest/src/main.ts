import 'reflect-metadata';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';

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

  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await app.listen(env.API_PORT, env.API_HOST);
  } catch (error) {
    app.log.fatal({ err: error }, 'Failed to start Bianchi Finance NestJS API');
    await app.close();
    await pool.end();
    process.exit(1);
  }
}

void bootstrap();
