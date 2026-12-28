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
  ACCOUNT_EXTERNAL_FLOW_REGISTRY,
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  LEDGER_CATEGORY_DELETED_EVENT,
  LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT,
  SHARED_TRANSACTION_GUARD_REGISTRY,
  type AccountExternalFlowRegistry,
  type ExpenseAdjustmentRecordedEvent,
  type LedgerCategoryDeletedEvent,
  type LedgerTransactionCategoryUpdatedEvent,
  type SharedTransactionGuardRegistry,
} from '../../ledger/index.js';
import {
  AnonymizeUserSharingOnAccountDeletionUseCase,
  ApplySharedExpenseAdjustmentUseCase,
  LinkPendingInvitationsOnUserRegisteredUseCase,
  ReassignShareCategoryUseCase,
  SyncOwnerShareCategoryUseCase,
} from '../application/use-cases/sharingEventUseCases.js';
import {
  SharingAccountExternalFlowAdapter,
  SharingTransactionGuardAdapter,
} from './adapters/sharingLedgerPortAdapters.js';

@Injectable()
export class SharingEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ACCOUNT_EXTERNAL_FLOW_REGISTRY)
    private readonly externalFlowRegistry: AccountExternalFlowRegistry,
    @Inject(SHARED_TRANSACTION_GUARD_REGISTRY)
    private readonly sharedGuardRegistry: SharedTransactionGuardRegistry,
    @Inject(SharingAccountExternalFlowAdapter)
    private readonly externalFlowAdapter: SharingAccountExternalFlowAdapter,
    @Inject(SharingTransactionGuardAdapter)
    private readonly sharedGuardAdapter: SharingTransactionGuardAdapter,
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
    // Register Sharing's adapters into Ledger's outgoing registries without coupling Ledger -> Sharing.
    this.externalFlowRegistry.register(this.externalFlowAdapter);
    this.sharedGuardRegistry.register(this.sharedGuardAdapter);

    this.eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      await this.linkPendingInvitations.execute(
        event.payload.userId,
        event.payload.emailNormalized,
      );
    });

    // Priority 10: MUST run BEFORE Ledger cleanup (priority 50) & Documents cleanup (priority 90)
    // so preserved shared transactions are detached before Ledger deletes remaining owned transactions.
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

    this.eventBus.subscribe<LedgerTransactionCategoryUpdatedEvent>(
      LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT,
      async (event) => {
        await this.syncOwnerShareCategory.execute(
          event.payload.ownerUserId,
          event.payload.transactionId,
          event.payload.categoryId,
        );
      },
    );

    this.eventBus.subscribe<LedgerCategoryDeletedEvent>(
      LEDGER_CATEGORY_DELETED_EVENT,
      async (event) => {
        await this.reassignShareCategory.execute(
          event.payload.ownerUserId,
          event.payload.deletedCategoryId,
          event.payload.replacementCategoryId,
        );
      },
    );
  }
}
