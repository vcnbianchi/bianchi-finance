import 'reflect-metadata';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';
import {
  CleanupExpiredAuthDataUseCase,
  NoopEmailSender,
  SmtpEmailSender,
  type EmailSenderPort,
} from './modules/auth/index.js';
import { CleanupAbandonedImportBatchesUseCase } from './modules/import-batches/index.js';
import type { IdempotencyExecutor } from './shared/application/services/idempotencyExecutor.js';
import { IDEMPOTENCY_EXECUTOR } from './shared/infrastructure/database/databaseTokens.js';

const ABANDONED_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours (DP-03)
const AUTH_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour (ADR-0010)

function createEmailSenderFromEnv(env: ReturnType<typeof loadEnv>): EmailSenderPort {
  if (!env.SMTP_HOST) {
    return new NoopEmailSender();
  }

  return new SmtpEmailSender({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.smtpSecure,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM,
  });
}

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const { pool } = createDatabaseClient(env.DATABASE_URL);
  const emailSender = createEmailSenderFromEnv(env);

  const app = await buildApp({
    pool,
    emailSender,
    logLevel: env.LOG_LEVEL,
    isProduction: env.NODE_ENV === 'production',
    allowedOrigin: env.WEB_ORIGIN,
    appPublicUrl: env.appPublicUrl,
    registrationEnabled: env.registrationEnabled,
    trustProxy: env.trustProxy,
    authRateLimitMax: env.AUTH_RATE_LIMIT_MAX ?? (env.NODE_ENV === 'test' ? 100 : undefined),
    authRateLimitWindowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  });

  const cleanupAbandoned = app.get(CleanupAbandonedImportBatchesUseCase);
  const cleanupAuthData = app.get(CleanupExpiredAuthDataUseCase);
  const idempotencyExecutor = app.get<IdempotencyExecutor>(IDEMPOTENCY_EXECUTOR);

  const runAbandonedCleanup = () => {
    void cleanupAbandoned.execute().catch((error) => {
      app.log.warn({ err: error }, 'Abandoned import batch cleanup failed');
    });
  };

  const runAuthCleanup = () => {
    void cleanupAuthData.execute().catch((error) => {
      app.log.warn({ err: error }, 'Expired auth data cleanup failed');
    });
    void idempotencyExecutor.cleanupExpired().catch((error) => {
      app.log.warn({ err: error }, 'Expired idempotency keys cleanup failed');
    });
  };

  const cleanupTimer = setInterval(runAbandonedCleanup, ABANDONED_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const authCleanupTimer = setInterval(runAuthCleanup, AUTH_CLEANUP_INTERVAL_MS);
  authCleanupTimer.unref();

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    clearInterval(authCleanupTimer);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await app.listen(env.API_PORT, env.API_HOST);
    runAbandonedCleanup();
    runAuthCleanup();
  } catch (error) {
    clearInterval(cleanupTimer);
    clearInterval(authCleanupTimer);
    app.log.fatal({ err: error }, 'Failed to start Bianchi Finance NestJS API');
    await app.close();
    await pool.end();
    process.exit(1);
  }
}

void bootstrap();
