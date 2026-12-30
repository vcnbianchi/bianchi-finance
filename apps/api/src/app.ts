import 'reflect-metadata';
import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyBaseLogger } from 'fastify';
import type { Pool } from 'pg';
import { AppModule } from './app.module.js';
import { createLoggerOptions } from './config/logger.js';
import type { FastifyTrustProxyValue } from './config/networkUtils.js';
import * as schema from './db/schema.js';
import { InMemoryEmailSender, type EmailSenderPort } from './modules/auth/index.js';
import type { DocumentExtractorPort, PdfExtractionQueuePort } from './modules/import-batches/index.js';
import type { FileStoragePort } from './modules/imported-documents/index.js';
import { NoopObservabilityService, type ObservabilityPort } from './shared/application/ports/observabilityPort.js';
import { GlobalExceptionFilter } from './shared/presentation/filters/globalExceptionFilter.js';

export interface BuildAppOptions {
  pool: Pool;
  fileStorage?: FileStoragePort;
  documentExtractor?: DocumentExtractorPort;
  pdfExtractionQueue?: PdfExtractionQueuePort;
  usePgBoss?: boolean;
  databaseUrl?: string;
  pgBossSchema?: string;
  pdfExtractionWorkerEnabled?: boolean;
  pdfExtractionPollIntervalSeconds?: number;
  onPdfQueueError?: (error: unknown) => void;
  emailSender?: EmailSenderPort;
  observability?: ObservabilityPort;
  logLevel?: string;
  logStream?: NodeJS.WritableStream;
  isProduction?: boolean;
  allowedOrigin?: string;
  appPublicUrl?: string;
  registrationEnabled?: boolean;
  trustProxy?: FastifyTrustProxyValue;
  authRateLimitMax?: number;
  authRateLimitWindowMs?: number;
}

export type BianchiApiApp = NestFastifyApplication & {
  readonly log: FastifyBaseLogger;
};

export async function buildApp(options: BuildAppOptions): Promise<BianchiApiApp> {
  const db = drizzle(options.pool, { schema });
  const isProduction = options.isProduction ?? false;
  const allowedOrigin = options.allowedOrigin ?? 'http://localhost:5173';
  const emailSender = options.emailSender ?? new InMemoryEmailSender();

  const fastifyAdapter = new FastifyAdapter({
    logger: createLoggerOptions(options.logLevel ?? 'info', options.logStream),
    trustProxy: options.trustProxy ?? false,
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot({
      pool: options.pool,
      db,
      auth: {
        isProduction,
        allowedOrigin,
        appPublicUrl: options.appPublicUrl ?? allowedOrigin,
        registrationEnabled: options.registrationEnabled ?? !isProduction,
        authRateLimitMax: options.authRateLimitMax ?? 10,
        authRateLimitWindowMs: options.authRateLimitWindowMs ?? 60_000,
        emailSender,
      },
      importedDocuments: {
        fileStorage: options.fileStorage,
      },
      importBatches: {
        documentExtractor: options.documentExtractor,
        pdfExtractionQueue: options.pdfExtractionQueue,
        usePgBoss: options.usePgBoss,
        databaseUrl: options.databaseUrl,
        pgBossSchema: options.pgBossSchema,
        workerEnabled: options.pdfExtractionWorkerEnabled,
        pollingIntervalSeconds: options.pdfExtractionPollIntervalSeconds,
        onQueueError: options.onPdfQueueError,
      },
    }),
    fastifyAdapter,
    { logger: false },
  );

  await app.register(fastifyHelmet, {
    global: true,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    hsts: isProduction
      ? {
          maxAge: 31_536_000,
          includeSubDomains: true,
        }
      : false,
    referrerPolicy: { policy: 'no-referrer' },
  });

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

  app.useGlobalFilters(new GlobalExceptionFilter(options.observability ?? new NoopObservabilityService()));

  await app.init();
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();

  Object.defineProperty(app, 'log', {
    get: () => fastify.log,
    configurable: true,
  });

  return app as BianchiApiApp;
}
