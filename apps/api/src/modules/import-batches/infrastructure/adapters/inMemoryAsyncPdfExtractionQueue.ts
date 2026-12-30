import type { OnModuleDestroy } from '@nestjs/common';
import type {
  PdfExtractionJobHandler,
  PdfExtractionJobPayload,
  PdfExtractionQueuePort,
} from '../../application/ports/pdfExtractionQueuePort.js';

/**
 * Lightweight asynchronous in-process queue adapter for unit tests and non-queue integration suites.
 * Preserves the exact async semantics (`enqueue` returns immediately; extraction runs off-request)
 * without opening extra PostgreSQL polling connections.
 */
export class InMemoryAsyncPdfExtractionQueue implements PdfExtractionQueuePort, OnModuleDestroy {
  private handler: PdfExtractionJobHandler | null = null;
  private readonly inFlight = new Set<Promise<void>>();
  private destroyed = false;

  public registerHandler(handler: PdfExtractionJobHandler): void {
    this.handler = handler;
  }

  public async enqueue(payload: PdfExtractionJobPayload): Promise<void> {
    if (this.destroyed || !this.handler) {
      return;
    }

    const handler = this.handler;
    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        if (this.destroyed) {
          resolve();
          return;
        }
        void handler(payload, { attemptNumber: 1, maxAttempts: 1 })
          .catch(() => undefined)
          .finally(resolve);
      });
    });

    this.inFlight.add(task);
    void task.finally(() => {
      this.inFlight.delete(task);
    });
  }

  public async waitForIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled(Array.from(this.inFlight));
    }
  }

  public async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    await this.waitForIdle();
  }
}
