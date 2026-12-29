import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { ACCOUNT_PORT, AccountsModule, type AccountPort } from '../../accounts/index.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import { CARD_PORT, CardsModule, type CardPort } from '../../cards/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TransactionAdjustmentQueryRegistry,
  TransactionDeletionGuardRegistry,
  type TransactionAdjustmentQueryProvider,
  type TransactionDeletionGuardProvider,
} from '../application/ports/transactionOutgoingPorts.js';
import { TransactionLinkResolver } from '../application/services/transactionLinkResolver.js';
import { TransactionPortService } from '../application/services/transactionPortService.js';
import {
  CleanupUserTransactionsUseCase,
  CreateTransactionUseCase,
  DeleteTransactionUseCase,
  GetTransactionUseCase,
  ListTransactionsUseCase,
  ReassignTransactionCategoryUseCase,
  UpdateTransactionUseCase,
} from '../application/use-cases/transactionUseCases.js';
import type { TransactionRepository } from '../domain/repositories/transactionRepository.js';
import { TransactionsController } from '../presentation/controllers/transactions.controller.js';
import {
  TransactionAccountFlowAdapter,
  TransactionCategoryUsageAdapter,
  TransactionStatementFlowAdapter,
} from './adapters/transactionRegistryAdapters.js';
import { DrizzleTransactionRepository } from './repositories/drizzleTransactionRepository.js';
import { TransactionsEventSubscriber } from './transactionsEventSubscriber.js';
import {
  TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
  TRANSACTION_DELETION_GUARD_REGISTRY,
  TRANSACTION_PORT,
  TRANSACTION_QUERY_PORT,
  TRANSACTION_REPOSITORY,
} from './transactionsTokens.js';

@Module({
  imports: [AccountsModule, CardsModule, StatementsModule, CategoriesModule],
  controllers: [TransactionsController],
  providers: [
    { provide: TRANSACTION_DELETION_GUARD_REGISTRY, useClass: TransactionDeletionGuardRegistry },
    {
      provide: TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
      useClass: TransactionAdjustmentQueryRegistry,
    },
    {
      provide: TRANSACTION_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleTransactionRepository(uow),
    },
    {
      provide: TransactionLinkResolver,
      inject: [ACCOUNT_PORT, CARD_PORT, STATEMENT_PORT, CATEGORY_PORT],
      useFactory: (
        accountPort: AccountPort,
        cardPort: CardPort,
        statementPort: StatementPort,
        categoryPort: CategoryPort,
      ) => new TransactionLinkResolver(accountPort, cardPort, statementPort, categoryPort),
    },
    {
      provide: TransactionPortService,
      inject: [
        TRANSACTION_REPOSITORY,
        STATEMENT_PORT,
        TransactionLinkResolver,
        TRANSACTION_DELETION_GUARD_REGISTRY,
        TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        stmtPort: StatementPort,
        linkResolver: TransactionLinkResolver,
        deletionGuard: TransactionDeletionGuardProvider,
        adjQuery: TransactionAdjustmentQueryProvider,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new TransactionPortService(
          txRepo,
          stmtPort,
          linkResolver,
          deletionGuard,
          adjQuery,
          eventBus,
          clock,
        ),
    },
    { provide: TRANSACTION_PORT, useExisting: TransactionPortService },
    { provide: TRANSACTION_QUERY_PORT, useExisting: TransactionPortService },
    {
      provide: ListTransactionsUseCase,
      inject: [TRANSACTION_REPOSITORY, STATEMENT_PORT, TRANSACTION_ADJUSTMENT_QUERY_REGISTRY],
      useFactory: (
        txRepo: TransactionRepository,
        stmtPort: StatementPort,
        adjQuery: TransactionAdjustmentQueryProvider,
      ) => new ListTransactionsUseCase(txRepo, stmtPort, adjQuery),
    },
    {
      provide: GetTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, STATEMENT_PORT, TRANSACTION_ADJUSTMENT_QUERY_REGISTRY],
      useFactory: (
        txRepo: TransactionRepository,
        stmtPort: StatementPort,
        adjQuery: TransactionAdjustmentQueryProvider,
      ) => new GetTransactionUseCase(txRepo, stmtPort, adjQuery),
    },
    {
      provide: CreateTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, TransactionLinkResolver, STATEMENT_PORT, UNIT_OF_WORK, CLOCK],
      useFactory: (
        txRepo: TransactionRepository,
        linkResolver: TransactionLinkResolver,
        stmtPort: StatementPort,
        uow: UnitOfWork,
        clock: Clock,
      ) => new CreateTransactionUseCase(txRepo, linkResolver, stmtPort, uow, clock),
    },
    {
      provide: UpdateTransactionUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        TransactionLinkResolver,
        STATEMENT_PORT,
        TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
        AUDIT_LOG_PORT,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        linkResolver: TransactionLinkResolver,
        stmtPort: StatementPort,
        adjQuery: TransactionAdjustmentQueryProvider,
        auditLog: AuditLogPort,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new UpdateTransactionUseCase(
          txRepo,
          linkResolver,
          stmtPort,
          adjQuery,
          auditLog,
          uow,
          eventBus,
          clock,
        ),
    },
    {
      provide: DeleteTransactionUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        STATEMENT_PORT,
        TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
        TRANSACTION_DELETION_GUARD_REGISTRY,
        UNIT_OF_WORK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        stmtPort: StatementPort,
        adjQuery: TransactionAdjustmentQueryProvider,
        deletionGuard: TransactionDeletionGuardProvider,
        uow: UnitOfWork,
      ) => new DeleteTransactionUseCase(txRepo, stmtPort, adjQuery, deletionGuard, uow),
    },
    {
      provide: ReassignTransactionCategoryUseCase,
      inject: [TRANSACTION_REPOSITORY, CLOCK],
      useFactory: (txRepo: TransactionRepository, clock: Clock) =>
        new ReassignTransactionCategoryUseCase(txRepo, clock),
    },
    {
      provide: CleanupUserTransactionsUseCase,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (txRepo: TransactionRepository) => new CleanupUserTransactionsUseCase(txRepo),
    },
    {
      provide: TransactionAccountFlowAdapter,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (txRepo: TransactionRepository) => new TransactionAccountFlowAdapter(txRepo),
    },
    {
      provide: TransactionCategoryUsageAdapter,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (txRepo: TransactionRepository) => new TransactionCategoryUsageAdapter(txRepo),
    },
    {
      provide: TransactionStatementFlowAdapter,
      inject: [TRANSACTION_REPOSITORY],
      useFactory: (txRepo: TransactionRepository) => new TransactionStatementFlowAdapter(txRepo),
    },
    TransactionsEventSubscriber,
  ],
  exports: [
    TRANSACTION_PORT,
    TRANSACTION_QUERY_PORT,
    TRANSACTION_DELETION_GUARD_REGISTRY,
    TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
  ],
})
export class TransactionsModule {}
