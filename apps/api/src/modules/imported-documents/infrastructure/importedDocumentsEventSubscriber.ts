import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import { CleanupUserImportedDocumentsUseCase } from '../application/use-cases/cleanupUserImportedDocumentsUseCase.js';

@Injectable()
export class ImportedDocumentsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(CleanupUserImportedDocumentsUseCase)
    private readonly cleanupUserImportedDocuments: CleanupUserImportedDocumentsUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserImportedDocuments.execute(event.payload.userId);
      },
      { priority: 90 },
    );
  }
}
