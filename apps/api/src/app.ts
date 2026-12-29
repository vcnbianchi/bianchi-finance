import 'reflect-metadata';
import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyBaseLogger } from 'fastify';
import type { Pool } from 'pg';
import { AppModule } from './app.module.js';
import { createLoggerOptions } from './config/logger.js';
import * as schema from './db/schema.js';
import type { DocumentExtractorPort } from './modules/import-batches/index.js';
import type { FileStoragePort } from './modules/imported-documents/index.js';
import { GlobalExceptionFilter } from './shared/presentation/filters/globalExceptionFilter.js';

export interface BuildAppOptions {
  pool: Pool;
  fileStorage?: FileStoragePort;
  documentExtractor?: DocumentExtractorPort;
  logLevel?: string;
  logStream?: NodeJS.WritableStream;
  isProduction?: boolean;
  allowedOrigin?: string;
  authRateLimitMax?: number;
  authRateLimitWindowMs?: number;
}

export type BianchiApiApp = NestFastifyApplication & {
  readonly log: FastifyBaseLogger;
};

export async function buildApp(options: BuildAppOptions): Promise<BianchiApiApp> {
  const db = drizzle(options.pool, { schema });

  const fastifyAdapter = new FastifyAdapter({
    logger: createLoggerOptions(options.logLevel ?? 'info', options.logStream),
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot({
      pool: options.pool,
      db,
      auth: {
        isProduction: options.isProduction ?? false,
        allowedOrigin: options.allowedOrigin ?? 'http://localhost:5173',
        authRateLimitMax: options.authRateLimitMax ?? 10,
        authRateLimitWindowMs: options.authRateLimitWindowMs ?? 60_000,
      },
      importedDocuments: {
        fileStorage: options.fileStorage,
      },
      importBatches: {
        documentExtractor: options.documentExtractor,
      },
    }),
    fastifyAdapter,
    { logger: false },
  );

  await app.register(fastifyCookie);
  await app.register(fastifyMultipart, {
    throwFileSizeLimit: true,
    // Preserve raw multipart filenames so validateAndSanitizeFilename rejects path traversal (SEC-05).
    preservePath: true,
    limits: {
      fileSize: MAX_IMPORTED_DOCUMENT_SIZE_BYTES,
      files: 1,
      fields: 5,
      fieldSize: 1024,
    },
  });

  app.useGlobalFilters(new GlobalExceptionFilter());

  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();

  Object.defineProperty(app, 'log', {
    get: () => fastify.log,
    configurable: true,
  });

  return app as BianchiApiApp;
}
