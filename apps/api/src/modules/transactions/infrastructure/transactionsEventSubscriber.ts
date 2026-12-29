import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../../shared/infrastructure/database/databaseTokens.js';
import {
  ACCOUNT_BALANCE_FLOW_REGISTRY,
  type AccountBalanceFlowRegistry,
} from '../../accounts/index.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  type AccountDeletionRequestedEvent,
} from '../../auth/index.js';
import {
  CATEGORY_DELETED_EVENT,
  CATEGORY_USAGE_REGISTRY,
  type CategoryDeletedEvent,
  type CategoryUsageRegistry,
} from '../../categories/index.js';
import {
  STATEMENT_FLOW_REGISTRY,
  type StatementFlowRegistry,
} from '../../statements/index.js';
import {
  CleanupUserTransactionsUseCase,
  ReassignTransactionCategoryUseCase,
} from '../application/use-cases/transactionUseCases.js';
import {
  TransactionAccountFlowAdapter,
  TransactionCategoryUsageAdapter,
  TransactionStatementFlowAdapter,
} from './adapters/transactionRegistryAdapters.js';

@Injectable()
export class TransactionsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ACCOUNT_BALANCE_FLOW_REGISTRY)
    private readonly accountFlowRegistry: AccountBalanceFlowRegistry,
    @Inject(CATEGORY_USAGE_REGISTRY)
    private readonly categoryUsageRegistry: CategoryUsageRegistry,
    @Inject(STATEMENT_FLOW_REGISTRY)
    private readonly statementFlowRegistry: StatementFlowRegistry,
    @Inject(TransactionAccountFlowAdapter)
    private readonly accountFlowAdapter: TransactionAccountFlowAdapter,
    @Inject(TransactionCategoryUsageAdapter)
    private readonly categoryUsageAdapter: TransactionCategoryUsageAdapter,
    @Inject(TransactionStatementFlowAdapter)
    private readonly statementFlowAdapter: TransactionStatementFlowAdapter,
    @Inject(ReassignTransactionCategoryUseCase)
    private readonly reassignCategory: ReassignTransactionCategoryUseCase,
    @Inject(CleanupUserTransactionsUseCase)
    private readonly cleanupUserTransactions: CleanupUserTransactionsUseCase,
  ) {}

  public onModuleInit(): void {
    this.accountFlowRegistry.register(this.accountFlowAdapter);
    this.categoryUsageRegistry.register(this.categoryUsageAdapter);
    this.statementFlowRegistry.register(this.statementFlowAdapter);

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
        await this.cleanupUserTransactions.execute(event.payload.userId);
      },
      { priority: 45 },
    );
  }
}
