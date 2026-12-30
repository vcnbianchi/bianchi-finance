import { describe, expect, it } from 'vitest';
import {
  confirmImportBatchBodySchema,
  confirmImportBatchResponseSchema,
  createImportBatchBodySchema,
  importBatchDetailResponseSchema,
  updateImportBatchItemBodySchema,
} from './import-batches.js';
import {
  importedDocumentListResponseSchema,
  importedDocumentTypeSchema,
  uploadImportedDocumentResponseSchema,
} from './imported-documents.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const NOW_ISO = '2026-04-01T12:00:00.000Z';

describe('Imported documents and import batches contracts', () => {
  it('validates imported document types, list, and upload response', () => {
    expect(importedDocumentTypeSchema.safeParse('statement').success).toBe(true);
    expect(importedDocumentTypeSchema.safeParse('invalid').success).toBe(false);

    const doc = {
      id: UUID_1,
      documentType: 'statement' as const,
      originalFilename: 'fatura-itau.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 12345,
      sha256Hash: 'a'.repeat(64),
      createdAt: NOW_ISO,
    };

    expect(importedDocumentListResponseSchema.parse({ documents: [doc] }).documents).toHaveLength(1);
    expect(
      uploadImportedDocumentResponseSchema.parse({
        document: doc,
        isDuplicateUpload: false,
        duplicateOfDocumentId: null,
      }).isDuplicateUpload,
    ).toBe(false);
  });

  it('validates import batch inputs, detail, and confirm response', () => {
    expect(createImportBatchBodySchema.parse(undefined)).toEqual({});
    expect(updateImportBatchItemBodySchema.safeParse({}).success).toBe(false);
    expect(confirmImportBatchBodySchema.safeParse({ idempotencyKey: 'short' }).success).toBe(false);
    expect(confirmImportBatchBodySchema.safeParse({ idempotencyKey: 'valid-idempotency-key' }).success).toBe(true);

    const summary = {
      id: UUID_1,
      importedDocumentId: UUID_2,
      documentFilename: 'fatura-itau.pdf',
      documentType: 'statement' as const,
      documentDeletedAt: null,
      status: 'ready_for_review' as const,
      isDuplicateDocument: false,
      duplicateOfDocumentId: null,
      defaultFinancialAccountId: null,
      defaultCreditCardId: UUID_3,
      errorMessage: null,
      warnings: [],
      totalItemsCount: 1,
      possibleDuplicatesCount: 0,
      confirmedAt: null,
      cancelledAt: null,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    };

    const detail = importBatchDetailResponseSchema.parse({
      batch: summary,
      items: [
        {
          id: UUID_3,
          importBatchId: UUID_1,
          lineOrder: 1,
          type: 'expense',
          description: 'Uber',
          amountCents: 2490,
          currencyCode: 'BRL',
          occurredOn: '2026-04-01',
          financialAccountId: null,
          creditCardId: UUID_3,
          categoryId: null,
          possibleDuplicate: false,
          candidateTransactionId: null,
          candidateTransaction: null,
          action: 'import',
          linkedTransactionId: null,
          createdTransactionId: null,
        },
      ],
    });
    expect(detail.items).toHaveLength(1);

    expect(
      confirmImportBatchResponseSchema.parse({
        batch: { ...summary, status: 'confirmed', confirmedAt: NOW_ISO },
        importedCount: 1,
        linkedCount: 0,
        ignoredCount: 0,
        alreadyConfirmed: false,
      }).importedCount,
    ).toBe(1);
  });
});
