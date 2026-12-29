import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import { CATEGORY_DELETED_EVENT, type CategoryDeletedEvent } from '../../categories/index.js';
import {
  CleanupUserInstallmentPurchasesUseCase,
  ReassignInstallmentPurchaseCategoryUseCase,
} from '../application/use-cases/installmentPurchaseUseCases.js';

@Injectable()
export class InstallmentPurchasesEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ReassignInstallmentPurchaseCategoryUseCase)
    private readonly reassignCategory: ReassignInstallmentPurchaseCategoryUseCase,
    @Inject(CleanupUserInstallmentPurchasesUseCase)
    private readonly cleanupUserInstallmentPurchases: CleanupUserInstallmentPurchasesUseCase,
  ) {}

  public onModuleInit(): void {
    this.eventBus.subscribe<CategoryDeletedEvent>(CATEGORY_DELETED_EVENT, async (event) => {
      await this.reassignCategory.execute(
        event.payload.ownerUserId,
        event.payload.deletedCategoryId,
        event.payload.replacementCategoryId,
      );
    });

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUserInstallmentPurchases.execute(event.payload.userId);
      },
      { priority: 50 },
    );
  }
}
