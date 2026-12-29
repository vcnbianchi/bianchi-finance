import type { ImportedDocumentType } from '@bianchi-finance/shared';

export interface ImportedDocumentHeader {
  id: string;
  originalFilename: string;
  documentType: ImportedDocumentType;
  deletedAt: Date | null;
}

export interface ActiveImportedDocumentForExtraction extends ImportedDocumentHeader {
  sha256Hash: string;
  buffer: Buffer;
}

export interface ImportedDocumentPort {
  findActiveForExtraction(
    documentId: string,
    ownerUserId: string,
  ): Promise<ActiveImportedDocumentForExtraction>;
  findDuplicateDocumentId(
    ownerUserId: string,
    sha256Hash: string,
    excludeDocumentId: string,
  ): Promise<string | null>;
  getHeaderById(documentId: string): Promise<ImportedDocumentHeader | null>;
  getHeadersByIds(documentIds: readonly string[]): Promise<Map<string, ImportedDocumentHeader>>;
  deleteBinaryAndMarkDeletedById(
    documentId: string,
    deletedAt: Date,
  ): Promise<{ deletedObject: boolean }>;
}
