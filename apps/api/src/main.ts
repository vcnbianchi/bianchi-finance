import 'reflect-metadata';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabaseClient } from './db/client.js';
import { assertRuntimeRoleEnforcesRls, inspectCurrentDatabaseRole } from './db/rlsRole.js';
import {
  CleanupExpiredAuthDataUseCase,
  NoopEmailSender,
  SmtpEmailSender,
  type EmailSenderPort,
} from './modules/auth/index.js';
import { CleanupAbandonedImportBatchesUseCase } from './modules/import-batches/index.js';
import { FILE_STORAGE_PORT, type FileStoragePort } from './modules/imported-documents/index.js';
import type { IdempotencyExecutor } from './shared/application/services/idempotencyExecutor.js';
import { IDEMPOTENCY_EXECUTOR } from './shared/infrastructure/database/databaseTokens.js';
import {
  checkSystemDependencies,
  DependencyHealthMonitor,
} from './shared/infrastructure/observability/dependencyHealthMonitor.js';
import { createObservabilityFromEnv } from './shared/infrastructure/observability/observabilityService.js';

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
  let appLogger: { warn: (obj: unknown, msg: string) => void } | null = null;

  if (env.enforceRlsRuntimeRole) {
    try {
      await assertRuntimeRoleEnforcesRls(pool);
    } catch (error) {
      await pool.end().catch(() => undefined);
      throw error;
    }
  }

  const observability = createObservabilityFromEnv(env, {
    service: 'bianchi-finance-api',
    onDeliveryError: (error) => {
      appLogger?.warn({ err: error }, 'Operational alert webhook delivery failed');
    },
  });

  const app = await buildApp({
    pool,
    databaseUrl: env.DATABASE_URL,
    usePgBoss: true,
    pdfExtractionWorkerEnabled: env.pdfExtractionWorkerEnabled,
    pdfExtractionPollIntervalSeconds: env.PDF_EXTRACTION_POLL_INTERVAL_SECONDS,
    onPdfQueueError: (error) => {
      appLogger?.warn({ err: error }, 'pg-boss PDF extraction queue error');
    },
    emailSender,
    observability,
    logLevel: env.LOG_LEVEL,
    isProduction: env.NODE_ENV === 'production',
    allowedOrigin: env.WEB_ORIGIN,
    appPublicUrl: env.appPublicUrl,
    registrationEnabled: env.registrationEnabled,
    trustProxy: env.trustProxy,
    authRateLimitMax: env.AUTH_RATE_LIMIT_MAX ?? (env.NODE_ENV === 'test' ? 100 : undefined),
    authRateLimitWindowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  });
  appLogger = app.log;

  if (!env.enforceRlsRuntimeRole) {
    const roleStatus = await inspectCurrentDatabaseRole(pool).catch(() => null);
    if (roleStatus && (roleStatus.isSuperuser || roleStatus.canBypassRls)) {
      app.log.warn(
        {
          roleName: roleStatus.roleName,
          isSuperuser: roleStatus.isSuperuser,
          canBypassRls: roleStatus.canBypassRls,
        },
        'API is connected with a PostgreSQL role that bypasses Row-Level Security. Use the dedicated NOSUPERUSER NOBYPASSRLS runtime role (bianchi_app).',
      );
    }
  }

  const cleanupAbandoned = app.get(CleanupAbandonedImportBatchesUseCase);
  const cleanupAuthData = app.get(CleanupExpiredAuthDataUseCase);
  const idempotencyExecutor = app.get<IdempotencyExecutor>(IDEMPOTENCY_EXECUTOR);
  const fileStorage = app.get<FileStoragePort>(FILE_STORAGE_PORT);

  const healthMonitor = new DependencyHealthMonitor({
    checkDependencies: () => checkSystemDependencies(pool, fileStorage),
    observability,
    onTransitionLog: (dependency, healthy) => {
      if (!healthy) {
        app.log.error({ dependency, status: 'down' }, 'Critical dependency became unhealthy');
      } else {
        app.log.info({ dependency, status: 'up' }, 'Critical dependency recovered');
      }
    },
  });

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

  const runHealthMonitorCheck = () => {
    void healthMonitor.checkOnce().catch((error) => {
      app.log.warn({ err: error }, 'Periodic dependency health check failed');
    });
  };

  const cleanupTimer = setInterval(runAbandonedCleanup, ABANDONED_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const authCleanupTimer = setInterval(runAuthCleanup, AUTH_CLEANUP_INTERVAL_MS);
  authCleanupTimer.unref();

  const healthMonitorTimer =
    env.HEALTH_MONITOR_INTERVAL_MS > 0 ? setInterval(runHealthMonitorCheck, env.HEALTH_MONITOR_INTERVAL_MS) : null;
  healthMonitorTimer?.unref();

  const stopTimers = () => {
    clearInterval(cleanupTimer);
    clearInterval(authCleanupTimer);
    if (healthMonitorTimer) {
      clearInterval(healthMonitorTimer);
    }
  };

  const closeResources = async () => {
    await app.close().catch((error) => app.log.warn({ err: error }, 'Error closing NestJS app'));
    await pool.end().catch((error) => app.log.warn({ err: error }, 'Error closing PostgreSQL pool'));
    await observability.close(3_000).catch((error) => app.log.warn({ err: error }, 'Error closing observability'));
  };

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    stopTimers();
    try {
      await closeResources();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  try {
    await app.listen(env.API_PORT, env.API_HOST);
    runAbandonedCleanup();
    runAuthCleanup();
    if (env.HEALTH_MONITOR_INTERVAL_MS > 0) {
      runHealthMonitorCheck();
    }
  } catch (error) {
    stopTimers();
    app.log.fatal({ err: error }, 'Failed to start Bianchi Finance NestJS API');
    await observability
      .reportServerError({
        error,
        errorCode: 'INTERNAL_ERROR',
        statusCode: 500,
        component: 'bootstrap',
      })
      .catch((obsError) => app.log.warn({ err: obsError }, 'Failed to report bootstrap error'));
    await closeResources();
    process.exit(1);
  }
}

void bootstrap();
