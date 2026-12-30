import { API_ERROR_CODES } from '@bianchi-finance/shared';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { ExternalServiceError } from '../../../../shared/domain/errors/domainError.js';
import {
  PDF_EXTRACTION_QUEUE_NAME,
  type PdfExtractionJobHandler,
  type PdfExtractionJobPayload,
  type PdfExtractionQueuePort,
} from '../../application/ports/pdfExtractionQueuePort.js';

export interface PgBossPdfExtractionQueueOptions {
  connectionString?: string;
  pool?: Pool;
  schema?: string;
  workerEnabled?: boolean;
  pollingIntervalSeconds?: number;
  retryLimit?: number;
  retryDelaySeconds?: number;
  expireInSeconds?: number;
  onError?: (error: unknown) => void;
}

const DEFAULT_RETRY_LIMIT = 2;
const DEFAULT_RETRY_DELAY_SECONDS = 5;
const DEFAULT_EXPIRE_IN_SECONDS = 60;
const DEFAULT_POLLING_INTERVAL_SECONDS = 1;

export class PgBossPdfExtractionQueue implements PdfExtractionQueuePort, OnModuleInit, OnModuleDestroy {
  private boss: PgBoss | null = null;
  private handler: PdfExtractionJobHandler | null = null;
  private started = false;
  private readonly retryLimit: number;
  private readonly retryDelaySeconds: number;
  private readonly expireInSeconds: number;
  private readonly pollingIntervalSeconds: number;
  private readonly workerEnabled: boolean;

  constructor(private readonly options: PgBossPdfExtractionQueueOptions) {
    this.retryLimit = options.retryLimit ?? DEFAULT_RETRY_LIMIT;
    this.retryDelaySeconds = options.retryDelaySeconds ?? DEFAULT_RETRY_DELAY_SECONDS;
    this.expireInSeconds = options.expireInSeconds ?? DEFAULT_EXPIRE_IN_SECONDS;
    this.pollingIntervalSeconds = Math.max(0.5, options.pollingIntervalSeconds ?? DEFAULT_POLLING_INTERVAL_SECONDS);
    this.workerEnabled = options.workerEnabled ?? true;
  }

  public registerHandler(handler: PdfExtractionJobHandler): void {
    this.handler = handler;
  }

  public async onModuleInit(): Promise<void> {
    if (this.started) {
      return;
    }

    const schema = this.options.schema ?? 'pgboss';
    const boss = this.options.connectionString
      ? new PgBoss({
          connectionString: this.options.connectionString,
          schema,
        })
      : this.options.pool
        ? new PgBoss({
            db: {
              executeSql: (text: string, values?: unknown[]) => this.options.pool!.query(text, values),
            },
            schema,
          })
        : null;

    if (!boss) {
      throw new Error('PgBossPdfExtractionQueue requires either connectionString or pool.');
    }

    boss.on('error', (error) => {
      this.options.onError?.(error);
    });

    await boss.start();
    await boss.createQueue(PDF_EXTRACTION_QUEUE_NAME, {
      retryLimit: this.retryLimit,
      retryDelay: this.retryDelaySeconds,
      expireInSeconds: this.expireInSeconds,
    });

    if (this.workerEnabled && this.handler) {
      const handler = this.handler;
      const maxAttempts = this.retryLimit + 1;
      await boss.work<PdfExtractionJobPayload>(
        PDF_EXTRACTION_QUEUE_NAME,
        { pollingIntervalSeconds: this.pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const jobRetryCount =
              typeof (job as { retryCount?: unknown }).retryCount === 'number'
                ? (job as { retryCount: number }).retryCount
                : 0;
            await handler(job.data, {
              attemptNumber: jobRetryCount + 1,
              maxAttempts,
            });
          }
        },
      );
    }

    this.boss = boss;
    this.started = true;
  }

  public async enqueue(payload: PdfExtractionJobPayload): Promise<void> {
    if (!this.boss || !this.started) {
      throw new ExternalServiceError(
        'A fila de extração de PDF está temporariamente indisponível. Tente novamente em instantes.',
        API_ERROR_CODES.PDF_EXTRACTION_QUEUE_UNAVAILABLE,
        503,
      );
    }

    try {
      await this.boss.send(PDF_EXTRACTION_QUEUE_NAME, payload, {
        singletonKey: payload.batchId,
        retryLimit: this.retryLimit,
        retryDelay: this.retryDelaySeconds,
        expireInSeconds: this.expireInSeconds,
      });
    } catch {
      throw new ExternalServiceError(
        'Não foi possível enfileirar a extração do PDF no momento. Tente novamente em instantes.',
        API_ERROR_CODES.PDF_EXTRACTION_QUEUE_UNAVAILABLE,
        503,
      );
    }
  }

  public async onModuleDestroy(): Promise<void> {
    if (!this.boss || !this.started) {
      return;
    }

    const current = this.boss;
    this.boss = null;
    this.started = false;
    await current.stop({ graceful: true, timeout: 10_000 }).catch(() => undefined);
  }
}
