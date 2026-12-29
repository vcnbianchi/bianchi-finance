import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type UserRegisteredEvent,
} from '../../auth/index.js';
import {
  CleanupUserCategoriesUseCase,
  SeedDefaultCategoriesUseCase,
} from '../application/use-cases/categoryUseCases.js';

@Injectable()
export class CategoriesEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(SeedDefaultCategoriesUseCase)
    private readonly seedDefaultCategories: SeedDefaultCategoriesUseCase,
    @Inject(CleanupUserCategoriesUseCase)
    private readonly cleanupUserCategories: CleanupUserCategoriesUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      await this.seedDefaultCategories.execute(event.payload.userId);
    });

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserCategories.execute(event.payload.userId);
      },
      { priority: 60 },
    );
  }
}
