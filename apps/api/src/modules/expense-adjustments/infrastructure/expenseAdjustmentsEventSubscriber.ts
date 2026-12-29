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
  STATEMENT_FLOW_REGISTRY,
  type StatementFlowRegistry,
} from '../../statements/index.js';
import {
  PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
  TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
  type PreservedSharedTransactionsDetachedEvent,
  type TransactionAdjustmentQueryRegistry,
} from '../../transactions/index.js';
import { CleanupUserExpenseAdjustmentsUseCase } from '../application/use-cases/expenseAdjustmentUseCases.js';
import {
  ExpenseAdjustmentAccountFlowAdapter,
  ExpenseAdjustmentStatementFlowAdapter,
  ExpenseAdjustmentTransactionQueryAdapter,
} from './adapters/expenseAdjustmentRegistryAdapters.js';

@Injectable()
export class ExpenseAdjustmentsEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(DOMAIN_EVENT_BUS) private readonly eventBus: DomainEventBus,
    @Inject(ACCOUNT_BALANCE_FLOW_REGISTRY)
    private readonly accountFlowRegistry: AccountBalanceFlowRegistry,
    @Inject(STATEMENT_FLOW_REGISTRY)
    private readonly statementFlowRegistry: StatementFlowRegistry,
    @Inject(TRANSACTION_ADJUSTMENT_QUERY_REGISTRY)
    private readonly txAdjustmentRegistry: TransactionAdjustmentQueryRegistry,
    @Inject(ExpenseAdjustmentAccountFlowAdapter)
    private readonly accountFlowAdapter: ExpenseAdjustmentAccountFlowAdapter,
    @Inject(ExpenseAdjustmentStatementFlowAdapter)
    private readonly statementFlowAdapter: ExpenseAdjustmentStatementFlowAdapter,
    @Inject(ExpenseAdjustmentTransactionQueryAdapter)
    private readonly txQueryAdapter: ExpenseAdjustmentTransactionQueryAdapter,
    @Inject(CleanupUserExpenseAdjustmentsUseCase)
    private readonly cleanupUseCase: CleanupUserExpenseAdjustmentsUseCase,
  ) {}

  public onModuleInit(): void {
    this.accountFlowRegistry.register(this.accountFlowAdapter);
    this.statementFlowRegistry.register(this.statementFlowAdapter);
    this.txAdjustmentRegistry.register(this.txQueryAdapter);

    this.eventBus.subscribe<PreservedSharedTransactionsDetachedEvent>(
      PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
      async (event) => {
        await this.cleanupUseCase.deleteForPreservedTransactions(
          event.payload.ownerUserId,
          event.payload.transactionIds,
        );
      },
    );

    this.eventBus.subscribe<AccountDeletionRequestedEvent>(
      ACCOUNT_DELETION_REQUESTED_EVENT,
      async (event) => {
        await this.cleanupUseCase.execute(event.payload.userId);
      },
      { priority: 40 },
    );
  }
}
