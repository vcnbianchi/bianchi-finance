export const PDF_EXTRACTION_QUEUE_NAME = 'import-batch-pdf-extraction' as const;

export interface PdfExtractionJobPayload {
  batchId: string;
  ownerUserId: string;
  importedDocumentId: string;
  referenceTimeZone: string;
  defaultCurrencyCode: string;
}

export interface PdfExtractionJobContext {
  attemptNumber: number;
  maxAttempts: number;
}

export type PdfExtractionJobHandler = (
  payload: PdfExtractionJobPayload,
  context: PdfExtractionJobContext,
) => Promise<void>;

/**
 * Outgoing application port decoupling ImportBatches from the concrete background queue implementation (pg-boss).
 */
export interface PdfExtractionQueuePort {
  enqueue(payload: PdfExtractionJobPayload): Promise<void>;
  registerHandler(handler: PdfExtractionJobHandler): void;
}
