import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { ImportedDocument } from '../../domain/entities/importedDocument.js';
import type { ImportedDocumentRepository } from '../../domain/repositories/importedDocumentRepository.js';
import type { FileStoragePort } from '../ports/fileStoragePort.js';
import type {
  ActiveImportedDocumentForExtraction,
  ActiveImportedDocumentHeader,
  ImportedDocumentHeader,
  ImportedDocumentPort,
} from '../ports/importedDocumentPort.js';

function toHeader(doc: ImportedDocument): ImportedDocumentHeader {
  return {
    id: doc.id,
    originalFilename: doc.originalFilename,
    documentType: doc.documentType,
    deletedAt: doc.deletedAt,
  };
}

export class ImportedDocumentPortService implements ImportedDocumentPort {
  constructor(
    private readonly documentRepository: ImportedDocumentRepository,
    private readonly fileStorage: FileStoragePort,
  ) {}

  public async findActiveHeaderForExtraction(
    documentId: string,
    ownerUserId: string,
  ): Promise<ActiveImportedDocumentHeader> {
    const doc = await this.documentRepository.findActiveByIdAndOwner(documentId, ownerUserId);
    if (!doc) {
      throw new NotFoundError('Documento não encontrado.', 'DOCUMENT_NOT_FOUND');
    }

    return {
      ...toHeader(doc),
      sha256Hash: doc.sha256Hash,
    };
  }

  public async findActiveForExtraction(
    documentId: string,
    ownerUserId: string,
  ): Promise<ActiveImportedDocumentForExtraction> {
    const doc = await this.documentRepository.findActiveByIdAndOwner(documentId, ownerUserId);
    if (!doc) {
      throw new NotFoundError('Documento não encontrado.', 'DOCUMENT_NOT_FOUND');
    }

    const stored = await this.fileStorage.getObject(doc.storageKey);
    if (!stored) {
      throw new NotFoundError('Documento não encontrado no armazenamento.', 'DOCUMENT_STORAGE_NOT_FOUND');
    }

    return {
      ...toHeader(doc),
      sha256Hash: doc.sha256Hash,
      buffer: stored.body,
    };
  }

  public async findDuplicateDocumentId(
    ownerUserId: string,
    sha256Hash: string,
    excludeDocumentId: string,
  ): Promise<string | null> {
    const duplicate = await this.documentRepository.findLatestByOwnerAndHash(
      ownerUserId,
      sha256Hash,
      excludeDocumentId,
    );
    return duplicate?.id ?? null;
  }

  public async getHeaderById(documentId: string): Promise<ImportedDocumentHeader | null> {
    const doc = await this.documentRepository.findById(documentId);
    return doc ? toHeader(doc) : null;
  }

  public async getHeadersByIds(documentIds: readonly string[]): Promise<Map<string, ImportedDocumentHeader>> {
    const uniqueIds = [...new Set(documentIds)];
    if (uniqueIds.length === 0) return new Map();

    const docs = await this.documentRepository.findByIds(uniqueIds);
    return new Map(docs.map((doc) => [doc.id, toHeader(doc)]));
  }

  public async deleteBinaryAndMarkDeletedById(
    documentId: string,
    deletedAt: Date,
  ): Promise<{ deletedObject: boolean }> {
    const doc = await this.documentRepository.findById(documentId);
    if (!doc || doc.isDeleted()) {
      return { deletedObject: false };
    }

    await this.fileStorage.deleteObject(doc.storageKey);
    await this.documentRepository.markDeletedById(doc.id, deletedAt);
    return { deletedObject: true };
  }
}
