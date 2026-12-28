import type { ImportBatchRepository } from '../../domain/repositories/importBatchRepository.js';
import type { ImportedDocumentRepository } from '../../domain/repositories/importedDocumentRepository.js';
import type { FileStoragePort } from '../ports/fileStoragePort.js';

/**
 * Deletes all private Import Batches, Imported Documents, and physical S3/MinIO PDFs
 * owned by a user during AccountDeletionRequestedEvent (SEC-10).
 */
export class CleanupUserDocumentsUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly documentRepository: ImportedDocumentRepository,
    private readonly fileStorage: FileStoragePort,
  ) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.batchRepository.deleteAllByOwner(ownerUserId);
    const activeStorageKeys =
      await this.documentRepository.deleteAllByOwnerReturningActiveStorageKeys(ownerUserId);

    for (const key of activeStorageKeys) {
      await this.fileStorage.deleteObject(key);
    }
  }
}
