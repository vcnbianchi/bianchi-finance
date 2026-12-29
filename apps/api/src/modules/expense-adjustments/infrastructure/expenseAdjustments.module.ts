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
import { CARD_PORT, CardsModule, type CardPort } from '../../cards/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TRANSACTION_PORT,
  TransactionsModule,
  type TransactionPort,
} from '../../transactions/index.js';
import {
  CleanupUserExpenseAdjustmentsUseCase,
  CreateExpenseAdjustmentUseCase,
  ListExpenseAdjustmentsUseCase,
} from '../application/use-cases/expenseAdjustmentUseCases.js';
import type { ExpenseAdjustmentRepository } from '../domain/repositories/expenseAdjustmentRepository.js';
import { ExpenseAdjustmentsController } from '../presentation/controllers/expenseAdjustments.controller.js';
import {
  ExpenseAdjustmentAccountFlowAdapter,
  ExpenseAdjustmentStatementFlowAdapter,
  ExpenseAdjustmentTransactionQueryAdapter,
} from './adapters/expenseAdjustmentRegistryAdapters.js';
import { ExpenseAdjustmentsEventSubscriber } from './expenseAdjustmentsEventSubscriber.js';
import { EXPENSE_ADJUSTMENT_REPOSITORY } from './expenseAdjustmentsTokens.js';
import { DrizzleExpenseAdjustmentRepository } from './repositories/drizzleExpenseAdjustmentRepository.js';

@Module({
  imports: [AccountsModule, CardsModule, StatementsModule, TransactionsModule],
  controllers: [ExpenseAdjustmentsController],
  providers: [
    {
      provide: EXPENSE_ADJUSTMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleExpenseAdjustmentRepository(uow),
    },
    {
      provide: ListExpenseAdjustmentsUseCase,
      inject: [TRANSACTION_PORT, STATEMENT_PORT, EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (
        txPort: TransactionPort,
        stmtPort: StatementPort,
        repo: ExpenseAdjustmentRepository,
      ) => new ListExpenseAdjustmentsUseCase(txPort, stmtPort, repo),
    },
    {
      provide: CreateExpenseAdjustmentUseCase,
      inject: [
        TRANSACTION_PORT,
        ACCOUNT_PORT,
        CARD_PORT,
        STATEMENT_PORT,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        txPort: TransactionPort,
        accountPort: AccountPort,
        cardPort: CardPort,
        stmtPort: StatementPort,
        repo: ExpenseAdjustmentRepository,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new CreateExpenseAdjustmentUseCase(
          txPort,
          accountPort,
          cardPort,
          stmtPort,
          repo,
          uow,
          eventBus,
          clock,
        ),
    },
    {
      provide: CleanupUserExpenseAdjustmentsUseCase,
      inject: [EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (repo: ExpenseAdjustmentRepository) =>
        new CleanupUserExpenseAdjustmentsUseCase(repo),
    },
    {
      provide: ExpenseAdjustmentAccountFlowAdapter,
      inject: [EXPENSE_ADJUSTMENT_REPOSITORY, TRANSACTION_PORT],
      useFactory: (repo: ExpenseAdjustmentRepository, txPort: TransactionPort) =>
        new ExpenseAdjustmentAccountFlowAdapter(repo, txPort),
    },
    {
      provide: ExpenseAdjustmentStatementFlowAdapter,
      inject: [EXPENSE_ADJUSTMENT_REPOSITORY, TRANSACTION_PORT],
      useFactory: (repo: ExpenseAdjustmentRepository, txPort: TransactionPort) =>
        new ExpenseAdjustmentStatementFlowAdapter(repo, txPort),
    },
    {
      provide: ExpenseAdjustmentTransactionQueryAdapter,
      inject: [EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (repo: ExpenseAdjustmentRepository) =>
        new ExpenseAdjustmentTransactionQueryAdapter(repo),
    },
    ExpenseAdjustmentsEventSubscriber,
  ],
})
export class ExpenseAdjustmentsModule {}
