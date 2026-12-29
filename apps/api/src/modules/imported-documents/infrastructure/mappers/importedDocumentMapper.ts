import type { ImportedDocumentType } from '@bianchi-finance/shared';
import { ImportedDocument } from '../../domain/entities/importedDocument.js';
import type { ImportedDocumentRecord } from '../schema.js';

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
