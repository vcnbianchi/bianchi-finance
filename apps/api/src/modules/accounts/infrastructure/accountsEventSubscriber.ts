import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import { CleanupUserAccountsUseCase } from '../application/use-cases/accountUseCases.js';

@Injectable()
export class AccountsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(CleanupUserAccountsUseCase)
    private readonly cleanupUserAccounts: CleanupUserAccountsUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserAccounts.execute(event.payload.userId);
      },
      { priority: 60 },
    );
  }
}
