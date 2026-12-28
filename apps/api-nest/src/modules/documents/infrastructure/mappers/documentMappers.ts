import type {
  ImportBatchItemAction,
  ImportBatchItemType,
  ImportBatchStatus,
  ImportedDocumentType,
} from '@bianchi-finance/shared';
import { ImportBatch } from '../../domain/entities/importBatch.js';
import { ImportBatchItem } from '../../domain/entities/importBatchItem.js';
import { ImportedDocument } from '../../domain/entities/importedDocument.js';
import type {
  ImportBatchItemRecord,
  ImportBatchRecord,
  ImportedDocumentRecord,
} from '../schema.js';

export class ImportedDocumentMapper {
  public static toDomain(row: ImportedDocumentRecord): ImportedDocument {
    return ImportedDocument.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      documentType: row.documentType as ImportedDocumentType,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      storageKey: row.storageKey,
      sha256Hash: row.sha256Hash,
      deletedAt: row.deletedAt,
      createdAt: row.createdAt,
    });
  }
}

export class ImportBatchMapper {
  public static toDomain(row: ImportBatchRecord): ImportBatch {
    return ImportBatch.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      importedDocumentId: row.importedDocumentId,
      status: row.status as ImportBatchStatus,
      isDuplicateDocument: row.isDuplicateDocument,
      duplicateOfDocumentId: row.duplicateOfDocumentId,
      defaultFinancialAccountId: row.defaultFinancialAccountId,
      defaultCreditCardId: row.defaultCreditCardId,
      idempotencyKey: row.idempotencyKey,
      errorMessage: row.errorMessage,
      warnings: Array.isArray(row.warnings) ? row.warnings : [],
      confirmedAt: row.confirmedAt,
      cancelledAt: row.cancelledAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class ImportBatchItemMapper {
  public static toDomain(row: ImportBatchItemRecord): ImportBatchItem {
    return ImportBatchItem.reconstitute({
      id: row.id,
      importBatchId: row.importBatchId,
      ownerUserId: row.ownerUserId,
      lineOrder: row.lineOrder,
      type: row.type as ImportBatchItemType,
      description: row.description,
      amountCents: Number(row.amountCents),
      currencyCode: row.currencyCode,
      occurredOn: row.occurredOn,
      financialAccountId: row.financialAccountId,
      creditCardId: row.creditCardId,
      categoryId: row.categoryId,
      possibleDuplicate: row.possibleDuplicate,
      candidateTransactionId: row.candidateTransactionId,
      action: row.action as ImportBatchItemAction,
      linkedTransactionId: row.linkedTransactionId,
      createdTransactionId: row.createdTransactionId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
