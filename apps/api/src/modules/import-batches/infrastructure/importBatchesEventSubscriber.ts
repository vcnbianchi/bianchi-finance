import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import {
  IMPORTED_DOCUMENT_DELETED_EVENT,
  type ImportedDocumentDeletedEvent,
} from '../../imported-documents/index.js';
import { CleanupUserImportBatchesUseCase } from '../application/use-cases/cleanupUserImportBatchesUseCase.js';

@Injectable()
export class ImportBatchesEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(CleanupUserImportBatchesUseCase)
    private readonly cleanupUserImportBatches: CleanupUserImportBatchesUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<ImportedDocumentDeletedEvent>(
      IMPORTED_DOCUMENT_DELETED_EVENT,
      async (event) => {
        await this.cleanupUserImportBatches.cancelOpenForDocument(
          event.payload.documentId,
          event.payload.ownerUserId,
          event.payload.deletedAt,
        );
      },
      { priority: 50 },
    );

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserImportBatches.deleteAllForOwner(event.payload.userId);
      },
      { priority: 85 },
    );
  }
}
