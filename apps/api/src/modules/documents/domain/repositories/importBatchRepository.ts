import type { ImportedDocumentType } from '@bianchi-finance/shared';
import type { ImportBatch } from '../entities/importBatch.js';

export interface DocumentHeaderInfo {
  id: string;
  originalFilename: string;
  documentType: ImportedDocumentType;
  storageKey: string;
  deletedAt: Date | null;
}

export interface ImportBatchWithHeader {
  batch: ImportBatch;
  document: DocumentHeaderInfo;
}

export interface ImportBatchSummaryRow extends ImportBatchWithHeader {
  totalItemsCount: number;
  possibleDuplicatesCount: number;
}

export interface ImportBatchRepository {
  findByDocumentId(importedDocumentId: string): Promise<ImportBatch | null>;
  findByIdAndOwner(id: string, ownerUserId: string): Promise<ImportBatch | null>;
  findByIdAndOwnerWithHeader(
    id: string,
    ownerUserId: string,
  ): Promise<ImportBatchWithHeader | null>;
  findByIdForUpdateWithHeader(
    id: string,
    ownerUserId?: string,
  ): Promise<ImportBatchWithHeader | null>;
  listSummariesByOwner(ownerUserId: string): Promise<ImportBatchSummaryRow[]>;
  findAbandonedBatchIds(cutoff: Date): Promise<string[]>;
  create(batch: ImportBatch): Promise<ImportBatch>;
  markFailed(id: string, errorMessage: string, updatedAt: Date): Promise<ImportBatch>;
  markReadyForReview(id: string, warnings: string[], updatedAt: Date): Promise<ImportBatch>;
  markConfirmed(id: string, idempotencyKey: string, confirmedAt: Date): Promise<ImportBatch>;
  markCancelledIfOpen(id: string, cancelledAt: Date): Promise<ImportBatch | null>;
  cancelOpenByDocumentId(
    importedDocumentId: string,
    ownerUserId: string,
    cancelledAt: Date,
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
