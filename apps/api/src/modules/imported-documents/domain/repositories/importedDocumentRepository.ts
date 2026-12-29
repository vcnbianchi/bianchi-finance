import type { ImportedDocument } from '../entities/importedDocument.js';

export interface ImportedDocumentRepository {
  findById(id: string): Promise<ImportedDocument | null>;
  findByIds(ids: readonly string[]): Promise<ImportedDocument[]>;
  findActiveByOwner(ownerUserId: string): Promise<ImportedDocument[]>;
  findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<ImportedDocument | null>;
  findLatestByOwnerAndHash(
    ownerUserId: string,
    sha256Hash: string,
    excludeDocumentId?: string,
  ): Promise<ImportedDocument | null>;
  create(document: ImportedDocument): Promise<ImportedDocument>;
  markDeleted(id: string, ownerUserId: string, deletedAt: Date): Promise<void>;
  markDeletedById(id: string, deletedAt: Date): Promise<void>;
  deleteAllByOwnerReturningActiveStorageKeys(ownerUserId: string): Promise<string[]>;
}
