import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { HealthResponse } from '@bianchi-finance/shared';
import { createLoggerOptions } from './config/logger.js';
import { checkDatabaseConnection } from './db/client.js';

export interface BuildAppOptions {
  pool: Pool;
  logLevel?: string;
  logStream?: NodeJS.WritableStream;
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: createLoggerOptions(options.logLevel ?? 'info', options.logStream),
  });

  app.setErrorHandler((error, request, reply) => {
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

  return app;
}
