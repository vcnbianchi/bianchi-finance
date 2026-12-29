import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import { CARD_CREATED_EVENT, type CardCreatedEvent } from '../../cards/index.js';
import {
  CleanupUserStatementsUseCase,
  EnsureInitialCardStatementUseCase,
} from '../application/use-cases/statementUseCases.js';

@Injectable()
export class StatementsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(EnsureInitialCardStatementUseCase)
    private readonly ensureInitialStatement: EnsureInitialCardStatementUseCase,
    @Inject(CleanupUserStatementsUseCase)
    private readonly cleanupUserStatements: CleanupUserStatementsUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<CardCreatedEvent>(CARD_CREATED_EVENT, async (event) => {
      await this.ensureInitialStatement.execute(
        event.payload.cardId,
        event.payload.ownerUserId,
        event.payload.initialCycle,
      );
    });

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserStatements.execute(event.payload.userId);
      },
      { priority: 55 },
    );
  }
}
