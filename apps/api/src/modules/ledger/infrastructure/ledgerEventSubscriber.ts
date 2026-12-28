import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type UserRegisteredEvent,
} from '../../auth/index.js';
import { SeedDefaultCategoriesUseCase } from '../application/use-cases/categoryUseCases.js';
import { CleanupUserLedgerUseCase } from '../application/use-cases/cleanupUserLedgerUseCase.js';

@Injectable()
export class LedgerEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(SeedDefaultCategoriesUseCase)
    private readonly seedDefaultCategories: SeedDefaultCategoriesUseCase,
    @Inject(CleanupUserLedgerUseCase)
    private readonly cleanupUserLedger: CleanupUserLedgerUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      await this.seedDefaultCategories.execute(event.payload.userId);
    });

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserLedger.execute(event.payload.userId);
      },
      { priority: 50 },
    );
  }
}
