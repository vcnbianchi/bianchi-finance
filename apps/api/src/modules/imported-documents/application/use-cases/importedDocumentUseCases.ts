import type {
  ImportedDocumentDto,
  ImportedDocumentType,
  UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { randomUUID } from 'node:crypto';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { API_ERROR_CODES, NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { ImportedDocument } from '../../domain/entities/importedDocument.js';
import {
  IMPORTED_DOCUMENT_DELETED_EVENT,
  type ImportedDocumentDeletedEvent,
} from '../../domain/events/importedDocumentEvents.js';
import type { ImportedDocumentRepository } from '../../domain/repositories/importedDocumentRepository.js';
import {
  buildContentDispositionHeader,
  validateAndSanitizeFilename,
  validatePdfBuffer,
  validatePdfMimeType,
} from '../../domain/services/pdfValidation.js';
import type { FileStoragePort } from '../ports/fileStoragePort.js';

function toImportedDocumentDto(doc: ImportedDocument): ImportedDocumentDto {
  return {
    id: doc.id,
    documentType: doc.documentType,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    sha256Hash: doc.sha256Hash,
    createdAt: doc.createdAt.toISOString(),
  };
}

export class ListImportedDocumentsUseCase {
  constructor(private readonly documentRepository: ImportedDocumentRepository) {}

  public async execute(ownerUserId: string): Promise<ImportedDocumentDto[]> {
    const docs = await this.documentRepository.findActiveByOwner(ownerUserId);
    return docs.map(toImportedDocumentDto);
  }
}

export interface UploadImportedDocumentInput {
  ownerUserId: string;
  documentType: ImportedDocumentType;
  filename: string;
  mimeType: string;
  buffer: Buffer;
}

export class UploadImportedDocumentUseCase {
  constructor(
    private readonly documentRepository: ImportedDocumentRepository,
    private readonly fileStorage: FileStoragePort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UploadImportedDocumentInput): Promise<UploadImportedDocumentResponse> {
    validatePdfMimeType(input.mimeType);
    const sanitizedFilename = validateAndSanitizeFilename(input.filename);
    const validatedPdf = validatePdfBuffer(input.buffer);

    // Include previously deleted documents so re-uploading a PDF deleted for privacy (SEC-06) still warns.
    const existingDuplicate = await this.documentRepository.findLatestByOwnerAndHash(
      input.ownerUserId,
      validatedPdf.sha256Hash,
    );

    const storageKey = randomUUID();
    await this.fileStorage.putObject({
      key: storageKey,
      body: input.buffer,
      contentType: 'application/pdf',
    });

    let created: ImportedDocument;
    try {
      const entity = ImportedDocument.create({
        ownerUserId: input.ownerUserId,
        documentType: input.documentType,
        originalFilename: sanitizedFilename,
        sizeBytes: validatedPdf.sizeBytes,
        storageKey,
        sha256Hash: validatedPdf.sha256Hash,
        now: this.clock.now(),
      });
      created = await this.documentRepository.create(entity);
    } catch (dbError) {
      await this.fileStorage.deleteObject(storageKey).catch(() => undefined);
      throw dbError;
    }

    return {
      document: toImportedDocumentDto(created),
      isDuplicateUpload: Boolean(existingDuplicate),
      duplicateOfDocumentId: existingDuplicate?.id ?? null,
    };
  }
}

export interface DownloadedDocumentResult {
  body: Buffer;
  contentType: string;
  contentDisposition: string;
}

export class DownloadImportedDocumentUseCase {
  constructor(
    private readonly documentRepository: ImportedDocumentRepository,
    private readonly fileStorage: FileStoragePort,
  ) {}

  public async execute(ownerUserId: string, documentId: string): Promise<DownloadedDocumentResult> {
    const record = await this.documentRepository.findActiveByIdAndOwner(documentId, ownerUserId);
    if (!record) {
      throw new NotFoundError('Documento não encontrado.', 'DOCUMENT_NOT_FOUND');
    }

    const stored = await this.fileStorage.getObject(record.storageKey);
    if (!stored) {
      throw new NotFoundError('Documento não encontrado no armazenamento.', API_ERROR_CODES.DOCUMENT_STORAGE_NOT_FOUND);
    }

    return {
      body: stored.body,
      contentType: 'application/pdf',
      contentDisposition: buildContentDispositionHeader(record.originalFilename),
    };
  }
}

export class DeleteImportedDocumentUseCase {
  constructor(
    private readonly documentRepository: ImportedDocumentRepository,
    private readonly fileStorage: FileStoragePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, documentId: string): Promise<void> {
    const record = await this.documentRepository.findActiveByIdAndOwner(documentId, ownerUserId);
    if (!record) {
      throw new NotFoundError('Documento não encontrado.', 'DOCUMENT_NOT_FOUND');
    }

    // Remove the physical binary from private S3/MinIO first (SEC-06).
    await this.fileStorage.deleteObject(record.storageKey);

    const now = this.clock.now();
    await this.unitOfWork.runInTransaction(async () => {
      await this.documentRepository.markDeleted(record.id, ownerUserId, now);
      await this.eventBus.publish<ImportedDocumentDeletedEvent>({
        name: IMPORTED_DOCUMENT_DELETED_EVENT,
        occurredAt: now,
        payload: {
          documentId: record.id,
          ownerUserId,
          deletedAt: now,
        },
      });
    });
  }
}
