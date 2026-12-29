import type { ImportBatchRepository } from '../../domain/repositories/importBatchRepository.js';

/**
 * Handles cross-domain lifecycle reactions for ImportBatches:
 * - Cancels open import batches when their source ImportedDocument is deleted.
 * - Deletes all user-owned import batches (and cascaded items) during AccountDeletionRequestedEvent.
 */
export class CleanupUserImportBatchesUseCase {
  constructor(private readonly batchRepository: ImportBatchRepository) {}

  public async cancelOpenForDocument(
    importedDocumentId: string,
    ownerUserId: string,
    cancelledAt: Date,
  ): Promise<void> {
    await this.batchRepository.cancelOpenByDocumentId(importedDocumentId, ownerUserId, cancelledAt);
  }

  public async deleteAllForOwner(ownerUserId: string): Promise<void> {
    await this.batchRepository.deleteAllByOwner(ownerUserId);
  }
}
