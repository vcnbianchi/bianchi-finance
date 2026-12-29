import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_BALANCE_FLOW_REGISTRY,
  type AccountBalanceFlowRegistry,
} from '../../accounts/index.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type UserRegisteredEvent,
} from '../../auth/index.js';
import {
  CATEGORY_DELETED_EVENT,
  CATEGORY_USAGE_REGISTRY,
  type CategoryDeletedEvent,
  type CategoryUsageRegistry,
} from '../../categories/index.js';
import {
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  type ExpenseAdjustmentRecordedEvent,
} from '../../expense-adjustments/index.js';
import {
  TRANSACTION_CATEGORY_UPDATED_EVENT,
  TRANSACTION_DELETION_GUARD_REGISTRY,
  type TransactionCategoryUpdatedEvent,
  type TransactionDeletionGuardRegistry,
} from '../../transactions/index.js';
import {
  AnonymizeUserSharingOnAccountDeletionUseCase,
  ApplySharedExpenseAdjustmentUseCase,
  LinkPendingInvitationsOnUserRegisteredUseCase,
  ReassignShareCategoryUseCase,
  SyncOwnerShareCategoryUseCase,
} from '../application/use-cases/sharingEventUseCases.js';
import {
  SharingAccountFlowAdapter,
  SharingCategoryUsageAdapter,
  SharingTransactionDeletionGuardAdapter,
} from './adapters/sharingLedgerPortAdapters.js';

@Injectable()
export class SharingEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ACCOUNT_BALANCE_FLOW_REGISTRY)
    private readonly accountFlowRegistry: AccountBalanceFlowRegistry,
    @Inject(CATEGORY_USAGE_REGISTRY)
    private readonly categoryUsageRegistry: CategoryUsageRegistry,
    @Inject(TRANSACTION_DELETION_GUARD_REGISTRY)
    private readonly txDeletionGuardRegistry: TransactionDeletionGuardRegistry,
    @Inject(SharingAccountFlowAdapter)
    private readonly accountFlowAdapter: SharingAccountFlowAdapter,
    @Inject(SharingCategoryUsageAdapter)
    private readonly categoryUsageAdapter: SharingCategoryUsageAdapter,
    @Inject(SharingTransactionDeletionGuardAdapter)
    private readonly txDeletionGuardAdapter: SharingTransactionDeletionGuardAdapter,
    @Inject(LinkPendingInvitationsOnUserRegisteredUseCase)
    private readonly linkPendingInvitations: LinkPendingInvitationsOnUserRegisteredUseCase,
    @Inject(ApplySharedExpenseAdjustmentUseCase)
    private readonly applySharedExpenseAdjustment: ApplySharedExpenseAdjustmentUseCase,
    @Inject(SyncOwnerShareCategoryUseCase)
    private readonly syncOwnerShareCategory: SyncOwnerShareCategoryUseCase,
    @Inject(ReassignShareCategoryUseCase)
    private readonly reassignShareCategory: ReassignShareCategoryUseCase,
    @Inject(AnonymizeUserSharingOnAccountDeletionUseCase)
    private readonly anonymizeUserSharing: AnonymizeUserSharingOnAccountDeletionUseCase,
  ) {}

  public onModuleInit(): void {
    this.accountFlowRegistry.register(this.accountFlowAdapter);
    this.categoryUsageRegistry.register(this.categoryUsageAdapter);
    this.txDeletionGuardRegistry.register(this.txDeletionGuardAdapter);

    this.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      await this.linkPendingInvitations.execute(
        event.payload.userId,
        event.payload.emailNormalized,
      );
    });

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.anonymizeUserSharing.execute(event.payload);
      },
      { priority: 10 },
    );

    this.eventBus.subscribe<ExpenseAdjustmentRecordedEvent>(
      EXPENSE_ADJUSTMENT_RECORDED_EVENT,
      async (event) => {
        await this.applySharedExpenseAdjustment.execute(event.payload);
      },
    );

    this.eventBus.subscribe<TransactionCategoryUpdatedEvent>(
      TRANSACTION_CATEGORY_UPDATED_EVENT,
      async (event) => {
        await this.syncOwnerShareCategory.execute(
          event.payload.ownerUserId,
          event.payload.transactionId,
          event.payload.categoryId,
        );
      },
    );

    this.eventBus.subscribe<CategoryDeletedEvent>(CATEGORY_DELETED_EVENT, async (event) => {
      await this.reassignShareCategory.execute(
        event.payload.ownerUserId,
        event.payload.deletedCategoryId,
        event.payload.replacementCategoryId,
      );
    });
  }
}
