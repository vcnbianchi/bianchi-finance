import type { HealthResponse } from '@bianchi-finance/shared';
import { drizzle } from 'drizzle-orm/node-postgres';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { createLoggerOptions } from './config/logger.js';
import { checkDatabaseConnection } from './db/client.js';
import * as schema from './db/schema.js';
import { registerAuthModule } from './modules/auth/authPlugin.js';
import { registerLedgerRoutes } from './modules/ledger/ledgerRoutes.js';

export interface BuildAppOptions {
  pool: Pool;
  logLevel?: string;
  logStream?: NodeJS.WritableStream;
  isProduction?: boolean;
  allowedOrigin?: string;
  authRateLimitMax?: number;
  authRateLimitWindowMs?: number;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: createLoggerOptions(options.logLevel ?? 'info', options.logStream),
  });

  const db = drizzle(options.pool, { schema });

  app.setErrorHandler((error, request, reply) => {
    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (statusCode === 429) {
      return reply.status(429).send({
        error: 'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
      });
    }

    request.log.error({ err: error }, 'Unhandled request error');
    return reply.status(500).send({
      error: 'Erro interno inesperado. Tente novamente mais tarde.',
      requestId: request.id,
    });
  });

  app.get('/health', async (_request, reply) => {
    const dbUp = await checkDatabaseConnection(options.pool);
    const body: HealthResponse = {
      status: dbUp ? 'ok' : 'degraded',
      service: 'bianchi-finance-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        database: dbUp ? 'up' : 'down',
      },
    };

    return reply.status(dbUp ? 200 : 503).send(body);
  });

  const { requireAuth, requireCsrf } = await registerAuthModule(app, {
    db,
    isProduction: options.isProduction ?? false,
    allowedOrigin: options.allowedOrigin ?? 'http://localhost:5173',
    authRateLimitMax: options.authRateLimitMax,
    authRateLimitWindowMs: options.authRateLimitWindowMs,
  });

  await registerLedgerRoutes(app, {
    db,
    requireAuth,
    requireCsrf,
  });

  return app;
}
