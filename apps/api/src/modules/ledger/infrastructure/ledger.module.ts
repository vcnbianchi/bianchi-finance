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
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import {
  AccountExternalFlowRegistry,
  type AccountExternalFlowPort,
} from '../application/ports/accountExternalFlowPort.js';
import {
  SharedTransactionGuardRegistry,
  type SharedTransactionGuardPort,
} from '../application/ports/sharedTransactionGuardPort.js';
import {
  LedgerAccountBalanceService,
  LedgerStatementReconciler,
  TransactionLinkResolver,
} from '../application/services/ledgerBalanceService.js';
import { LedgerImportService } from '../application/services/ledgerImportService.js';
import { LedgerQueryService } from '../application/services/ledgerQueryService.js';
import { LedgerSharingService } from '../application/services/ledgerSharingService.js';
import {
  ArchiveCategoryUseCase,
  CreateCategoryUseCase,
  DeleteCategoryUseCase,
  ListCategoriesUseCase,
  RenameCategoryUseCase,
  SeedDefaultCategoriesUseCase,
  UnarchiveCategoryUseCase,
} from '../application/use-cases/categoryUseCases.js';
import { CleanupUserLedgerUseCase } from '../application/use-cases/cleanupUserLedgerUseCase.js';
import {
  ArchiveCreditCardUseCase,
  CreateCreditCardUseCase,
  ListCardStatementsUseCase,
  ListCreditCardsUseCase,
  UnarchiveCreditCardUseCase,
  UpdateCreditCardUseCase,
} from '../application/use-cases/creditCardUseCases.js';
import {
  CreateExpenseAdjustmentUseCase,
  ListExpenseAdjustmentsUseCase,
} from '../application/use-cases/expenseAdjustmentUseCases.js';
import {
  ArchiveFinancialAccountUseCase,
  CreateFinancialAccountUseCase,
  ListFinancialAccountsUseCase,
  UnarchiveFinancialAccountUseCase,
  UpdateFinancialAccountUseCase,
} from '../application/use-cases/financialAccountUseCases.js';
import {
  CreateInstallmentPurchaseUseCase,
  DeleteInstallmentPurchaseUseCase,
  GetInstallmentPurchaseUseCase,
} from '../application/use-cases/installmentPurchaseUseCases.js';
import {
  CreateTransactionUseCase,
  DeleteTransactionUseCase,
  GetTransactionUseCase,
  ListTransactionsUseCase,
  UpdateTransactionUseCase,
} from '../application/use-cases/transactionUseCases.js';
import type { CategoryRepository } from '../domain/repositories/categoryRepository.js';
import type { CreditCardRepository } from '../domain/repositories/creditCardRepository.js';
import type { ExpenseAdjustmentRepository } from '../domain/repositories/expenseAdjustmentRepository.js';
import type { FinancialAccountRepository } from '../domain/repositories/financialAccountRepository.js';
import type { InstallmentPurchaseRepository } from '../domain/repositories/installmentPurchaseRepository.js';
import type { StatementRepository } from '../domain/repositories/statementRepository.js';
import type { TransactionRepository } from '../domain/repositories/transactionRepository.js';
import { CategoriesController } from '../presentation/controllers/categories.controller.js';
import { CreditCardsController } from '../presentation/controllers/creditCards.controller.js';
import { FinancialAccountsController } from '../presentation/controllers/financialAccounts.controller.js';
import { InstallmentPurchasesController } from '../presentation/controllers/installmentPurchases.controller.js';
import { TransactionsController } from '../presentation/controllers/transactions.controller.js';
import { LedgerEventSubscriber } from './ledgerEventSubscriber.js';
import {
  ACCOUNT_EXTERNAL_FLOW_PORT,
  ACCOUNT_EXTERNAL_FLOW_REGISTRY,
  CATEGORY_REPOSITORY,
  CREDIT_CARD_REPOSITORY,
  EXPENSE_ADJUSTMENT_REPOSITORY,
  FINANCIAL_ACCOUNT_REPOSITORY,
  INSTALLMENT_PURCHASE_REPOSITORY,
  LEDGER_IMPORT_PORT,
  LEDGER_QUERY_PORT,
  LEDGER_SHARING_PORT,
  SHARED_TRANSACTION_GUARD_PORT,
  SHARED_TRANSACTION_GUARD_REGISTRY,
  STATEMENT_REPOSITORY,
  TRANSACTION_REPOSITORY,
} from './ledgerTokens.js';
import { DrizzleCategoryRepository } from './repositories/drizzleCategoryRepository.js';
import { DrizzleCreditCardRepository } from './repositories/drizzleCreditCardRepository.js';
import { DrizzleExpenseAdjustmentRepository } from './repositories/drizzleExpenseAdjustmentRepository.js';
import { DrizzleFinancialAccountRepository } from './repositories/drizzleFinancialAccountRepository.js';
import { DrizzleInstallmentPurchaseRepository } from './repositories/drizzleInstallmentPurchaseRepository.js';
import { DrizzleStatementRepository } from './repositories/drizzleStatementRepository.js';
import { DrizzleTransactionRepository } from './repositories/drizzleTransactionRepository.js';

@Module({
  controllers: [
    FinancialAccountsController,
    CreditCardsController,
    CategoriesController,
    TransactionsController,
    InstallmentPurchasesController,
  ],
  providers: [
    // Outgoing optional ports backed by registries so Sharing registers adapters on init without coupling Ledger -> Sharing
    { provide: ACCOUNT_EXTERNAL_FLOW_REGISTRY, useClass: AccountExternalFlowRegistry },
    { provide: ACCOUNT_EXTERNAL_FLOW_PORT, useExisting: ACCOUNT_EXTERNAL_FLOW_REGISTRY },
    { provide: SHARED_TRANSACTION_GUARD_REGISTRY, useClass: SharedTransactionGuardRegistry },
    { provide: SHARED_TRANSACTION_GUARD_PORT, useExisting: SHARED_TRANSACTION_GUARD_REGISTRY },

    // Drizzle repositories (1 per entity)
    {
      provide: FINANCIAL_ACCOUNT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleFinancialAccountRepository(uow),
    },
    {
      provide: CREDIT_CARD_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleCreditCardRepository(uow),
    },
    {
      provide: STATEMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleStatementRepository(uow),
    },
    {
      provide: CATEGORY_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleCategoryRepository(uow),
    },
    {
      provide: INSTALLMENT_PURCHASE_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleInstallmentPurchaseRepository(uow),
    },
    {
      provide: TRANSACTION_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleTransactionRepository(uow),
    },
    {
      provide: EXPENSE_ADJUSTMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleExpenseAdjustmentRepository(uow),
    },

    // Pure application services
    {
      provide: LedgerAccountBalanceService,
      inject: [TRANSACTION_REPOSITORY, ACCOUNT_EXTERNAL_FLOW_PORT],
      useFactory: (txRepo: TransactionRepository, externalFlows: AccountExternalFlowPort) =>
        new LedgerAccountBalanceService(txRepo, externalFlows),
    },
    {
      provide: LedgerStatementReconciler,
      inject: [STATEMENT_REPOSITORY, CLOCK],
      useFactory: (stmtRepo: StatementRepository, clock: Clock) =>
        new LedgerStatementReconciler(stmtRepo, clock),
    },
    {
      provide: TransactionLinkResolver,
      inject: [
        FINANCIAL_ACCOUNT_REPOSITORY,
        CREDIT_CARD_REPOSITORY,
        STATEMENT_REPOSITORY,
        CATEGORY_REPOSITORY,
      ],
      useFactory: (
        accountRepo: FinancialAccountRepository,
        cardRepo: CreditCardRepository,
        stmtRepo: StatementRepository,
        catRepo: CategoryRepository,
      ) => new TransactionLinkResolver(accountRepo, cardRepo, stmtRepo, catRepo),
    },

    // Financial Account use cases
    {
      provide: ListFinancialAccountsUseCase,
      inject: [FINANCIAL_ACCOUNT_REPOSITORY, LedgerAccountBalanceService],
      useFactory: (repo: FinancialAccountRepository, balanceService: LedgerAccountBalanceService) =>
        new ListFinancialAccountsUseCase(repo, balanceService),
    },
    {
      provide: CreateFinancialAccountUseCase,
      inject: [FINANCIAL_ACCOUNT_REPOSITORY, CLOCK],
      useFactory: (repo: FinancialAccountRepository, clock: Clock) =>
        new CreateFinancialAccountUseCase(repo, clock),
    },
    {
      provide: UpdateFinancialAccountUseCase,
      inject: [FINANCIAL_ACCOUNT_REPOSITORY, LedgerAccountBalanceService, CLOCK],
      useFactory: (
        repo: FinancialAccountRepository,
        balanceService: LedgerAccountBalanceService,
        clock: Clock,
      ) => new UpdateFinancialAccountUseCase(repo, balanceService, clock),
    },
    {
      provide: ArchiveFinancialAccountUseCase,
      inject: [FINANCIAL_ACCOUNT_REPOSITORY, LedgerAccountBalanceService, CLOCK],
      useFactory: (
        repo: FinancialAccountRepository,
        balanceService: LedgerAccountBalanceService,
        clock: Clock,
      ) => new ArchiveFinancialAccountUseCase(repo, balanceService, clock),
    },
    {
      provide: UnarchiveFinancialAccountUseCase,
      inject: [FINANCIAL_ACCOUNT_REPOSITORY, LedgerAccountBalanceService, CLOCK],
      useFactory: (
        repo: FinancialAccountRepository,
        balanceService: LedgerAccountBalanceService,
        clock: Clock,
      ) => new UnarchiveFinancialAccountUseCase(repo, balanceService, clock),
    },

    // Credit Card & Statement use cases
    {
      provide: ListCreditCardsUseCase,
      inject: [CREDIT_CARD_REPOSITORY],
      useFactory: (repo: CreditCardRepository) => new ListCreditCardsUseCase(repo),
    },
    {
      provide: CreateCreditCardUseCase,
      inject: [CREDIT_CARD_REPOSITORY, STATEMENT_REPOSITORY, UNIT_OF_WORK, CLOCK],
      useFactory: (
        cardRepo: CreditCardRepository,
        stmtRepo: StatementRepository,
        uow: UnitOfWork,
        clock: Clock,
      ) => new CreateCreditCardUseCase(cardRepo, stmtRepo, uow, clock),
    },
    {
      provide: UpdateCreditCardUseCase,
      inject: [CREDIT_CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CreditCardRepository, clock: Clock) =>
        new UpdateCreditCardUseCase(repo, clock),
    },
    {
      provide: ArchiveCreditCardUseCase,
      inject: [CREDIT_CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CreditCardRepository, clock: Clock) =>
        new ArchiveCreditCardUseCase(repo, clock),
    },
    {
      provide: UnarchiveCreditCardUseCase,
      inject: [CREDIT_CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CreditCardRepository, clock: Clock) =>
        new UnarchiveCreditCardUseCase(repo, clock),
    },
    {
      provide: ListCardStatementsUseCase,
      inject: [CREDIT_CARD_REPOSITORY, STATEMENT_REPOSITORY, LedgerStatementReconciler],
      useFactory: (
        cardRepo: CreditCardRepository,
        stmtRepo: StatementRepository,
        reconciler: LedgerStatementReconciler,
      ) => new ListCardStatementsUseCase(cardRepo, stmtRepo, reconciler),
    },

    // Category use cases
    {
      provide: SeedDefaultCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY, CLOCK],
      useFactory: (repo: CategoryRepository, clock: Clock) =>
        new SeedDefaultCategoriesUseCase(repo, clock),
    },
    {
      provide: ListCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY, TRANSACTION_REPOSITORY, SHARED_TRANSACTION_GUARD_PORT],
      useFactory: (
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        sharedGuard: SharedTransactionGuardPort,
      ) => new ListCategoriesUseCase(catRepo, txRepo, sharedGuard),
    },
    {
      provide: CreateCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CLOCK],
      useFactory: (repo: CategoryRepository, clock: Clock) =>
        new CreateCategoryUseCase(repo, clock),
    },
    {
      provide: RenameCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, TRANSACTION_REPOSITORY, SHARED_TRANSACTION_GUARD_PORT, CLOCK],
      useFactory: (
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        sharedGuard: SharedTransactionGuardPort,
        clock: Clock,
      ) => new RenameCategoryUseCase(catRepo, txRepo, sharedGuard, clock),
    },
    {
      provide: ArchiveCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, TRANSACTION_REPOSITORY, SHARED_TRANSACTION_GUARD_PORT, CLOCK],
      useFactory: (
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        sharedGuard: SharedTransactionGuardPort,
        clock: Clock,
      ) => new ArchiveCategoryUseCase(catRepo, txRepo, sharedGuard, clock),
    },
    {
      provide: UnarchiveCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, TRANSACTION_REPOSITORY, SHARED_TRANSACTION_GUARD_PORT, CLOCK],
      useFactory: (
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        sharedGuard: SharedTransactionGuardPort,
        clock: Clock,
      ) => new UnarchiveCategoryUseCase(catRepo, txRepo, sharedGuard, clock),
    },
    {
      provide: DeleteCategoryUseCase,
      inject: [
        CATEGORY_REPOSITORY,
        TRANSACTION_REPOSITORY,
        INSTALLMENT_PURCHASE_REPOSITORY,
        SHARED_TRANSACTION_GUARD_PORT,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        installmentRepo: InstallmentPurchaseRepository,
        sharedGuard: SharedTransactionGuardPort,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new DeleteCategoryUseCase(
          catRepo,
          txRepo,
          installmentRepo,
          sharedGuard,
          uow,
          eventBus,
          clock,
        ),
    },

    // Transaction use cases
    {
      provide: ListTransactionsUseCase,
      inject: [TRANSACTION_REPOSITORY, EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (txRepo: TransactionRepository, adjRepo: ExpenseAdjustmentRepository) =>
        new ListTransactionsUseCase(txRepo, adjRepo),
    },
    {
      provide: GetTransactionUseCase,
      inject: [TRANSACTION_REPOSITORY, EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (txRepo: TransactionRepository, adjRepo: ExpenseAdjustmentRepository) =>
        new GetTransactionUseCase(txRepo, adjRepo),
    },
    {
      provide: CreateTransactionUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        TransactionLinkResolver,
        LedgerStatementReconciler,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
        uow: UnitOfWork,
        clock: Clock,
      ) => new CreateTransactionUseCase(txRepo, linkResolver, reconciler, uow, clock),
    },
    {
      provide: UpdateTransactionUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        TransactionLinkResolver,
        LedgerStatementReconciler,
        AUDIT_LOG_PORT,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
        auditLog: AuditLogPort,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new UpdateTransactionUseCase(
          txRepo,
          adjRepo,
          linkResolver,
          reconciler,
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
        EXPENSE_ADJUSTMENT_REPOSITORY,
        LedgerStatementReconciler,
        SHARED_TRANSACTION_GUARD_PORT,
        UNIT_OF_WORK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        reconciler: LedgerStatementReconciler,
        sharedGuard: SharedTransactionGuardPort,
        uow: UnitOfWork,
      ) => new DeleteTransactionUseCase(txRepo, adjRepo, reconciler, sharedGuard, uow),
    },

    // Installment Purchase use cases
    {
      provide: GetInstallmentPurchaseUseCase,
      inject: [INSTALLMENT_PURCHASE_REPOSITORY, TRANSACTION_REPOSITORY, STATEMENT_REPOSITORY],
      useFactory: (
        purchaseRepo: InstallmentPurchaseRepository,
        txRepo: TransactionRepository,
        stmtRepo: StatementRepository,
      ) => new GetInstallmentPurchaseUseCase(purchaseRepo, txRepo, stmtRepo),
    },
    {
      provide: CreateInstallmentPurchaseUseCase,
      inject: [
        INSTALLMENT_PURCHASE_REPOSITORY,
        TRANSACTION_REPOSITORY,
        STATEMENT_REPOSITORY,
        TransactionLinkResolver,
        LedgerStatementReconciler,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        purchaseRepo: InstallmentPurchaseRepository,
        txRepo: TransactionRepository,
        stmtRepo: StatementRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new CreateInstallmentPurchaseUseCase(
          purchaseRepo,
          txRepo,
          stmtRepo,
          linkResolver,
          reconciler,
          uow,
          clock,
        ),
    },
    {
      provide: DeleteInstallmentPurchaseUseCase,
      inject: [
        INSTALLMENT_PURCHASE_REPOSITORY,
        TRANSACTION_REPOSITORY,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        LedgerStatementReconciler,
        SHARED_TRANSACTION_GUARD_PORT,
        UNIT_OF_WORK,
      ],
      useFactory: (
        purchaseRepo: InstallmentPurchaseRepository,
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        reconciler: LedgerStatementReconciler,
        sharedGuard: SharedTransactionGuardPort,
        uow: UnitOfWork,
      ) =>
        new DeleteInstallmentPurchaseUseCase(
          purchaseRepo,
          txRepo,
          adjRepo,
          reconciler,
          sharedGuard,
          uow,
        ),
    },

    // Expense Adjustment use cases
    {
      provide: ListExpenseAdjustmentsUseCase,
      inject: [TRANSACTION_REPOSITORY, EXPENSE_ADJUSTMENT_REPOSITORY],
      useFactory: (txRepo: TransactionRepository, adjRepo: ExpenseAdjustmentRepository) =>
        new ListExpenseAdjustmentsUseCase(txRepo, adjRepo),
    },
    {
      provide: CreateExpenseAdjustmentUseCase,
      inject: [
        TRANSACTION_REPOSITORY,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        STATEMENT_REPOSITORY,
        TransactionLinkResolver,
        LedgerStatementReconciler,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        stmtRepo: StatementRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) =>
        new CreateExpenseAdjustmentUseCase(
          txRepo,
          adjRepo,
          stmtRepo,
          linkResolver,
          reconciler,
          uow,
          eventBus,
          clock,
        ),
    },

    // Cleanup on account deletion + event subscriptions
    {
      provide: CleanupUserLedgerUseCase,
      inject: [
        EXPENSE_ADJUSTMENT_REPOSITORY,
        TRANSACTION_REPOSITORY,
        INSTALLMENT_PURCHASE_REPOSITORY,
        STATEMENT_REPOSITORY,
        CREDIT_CARD_REPOSITORY,
        FINANCIAL_ACCOUNT_REPOSITORY,
        CATEGORY_REPOSITORY,
      ],
      useFactory: (
        adjRepo: ExpenseAdjustmentRepository,
        txRepo: TransactionRepository,
        installmentRepo: InstallmentPurchaseRepository,
        stmtRepo: StatementRepository,
        cardRepo: CreditCardRepository,
        accountRepo: FinancialAccountRepository,
        catRepo: CategoryRepository,
      ) =>
        new CleanupUserLedgerUseCase(
          adjRepo,
          txRepo,
          installmentRepo,
          stmtRepo,
          cardRepo,
          accountRepo,
          catRepo,
        ),
    },
    {
      provide: LedgerImportService,
      inject: [TRANSACTION_REPOSITORY, TransactionLinkResolver, LedgerStatementReconciler, CLOCK],
      useFactory: (
        txRepo: TransactionRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
        clock: Clock,
      ) => new LedgerImportService(txRepo, linkResolver, reconciler, clock),
    },
    {
      provide: LEDGER_IMPORT_PORT,
      useExisting: LedgerImportService,
    },
    {
      provide: LedgerSharingService,
      inject: [
        TRANSACTION_REPOSITORY,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        TransactionLinkResolver,
        LedgerStatementReconciler,
      ],
      useFactory: (
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        linkResolver: TransactionLinkResolver,
        reconciler: LedgerStatementReconciler,
      ) => new LedgerSharingService(txRepo, adjRepo, linkResolver, reconciler),
    },
    {
      provide: LEDGER_SHARING_PORT,
      useExisting: LedgerSharingService,
    },
    {
      provide: LedgerQueryService,
      inject: [
        FINANCIAL_ACCOUNT_REPOSITORY,
        CREDIT_CARD_REPOSITORY,
        STATEMENT_REPOSITORY,
        CATEGORY_REPOSITORY,
        TRANSACTION_REPOSITORY,
        EXPENSE_ADJUSTMENT_REPOSITORY,
        LedgerAccountBalanceService,
        LedgerStatementReconciler,
      ],
      useFactory: (
        accountRepo: FinancialAccountRepository,
        cardRepo: CreditCardRepository,
        stmtRepo: StatementRepository,
        catRepo: CategoryRepository,
        txRepo: TransactionRepository,
        adjRepo: ExpenseAdjustmentRepository,
        balanceService: LedgerAccountBalanceService,
        reconciler: LedgerStatementReconciler,
      ) =>
        new LedgerQueryService(
          accountRepo,
          cardRepo,
          stmtRepo,
          catRepo,
          txRepo,
          adjRepo,
          balanceService,
          reconciler,
        ),
    },
    {
      provide: LEDGER_QUERY_PORT,
      useExisting: LedgerQueryService,
    },
    LedgerEventSubscriber,
  ],
  exports: [
    ACCOUNT_EXTERNAL_FLOW_REGISTRY,
    SHARED_TRANSACTION_GUARD_REGISTRY,
    LEDGER_IMPORT_PORT,
    LEDGER_SHARING_PORT,
    LEDGER_QUERY_PORT,
    LedgerAccountBalanceService,
    LedgerStatementReconciler,
    TransactionLinkResolver,
    FINANCIAL_ACCOUNT_REPOSITORY,
    CREDIT_CARD_REPOSITORY,
    STATEMENT_REPOSITORY,
    CATEGORY_REPOSITORY,
    TRANSACTION_REPOSITORY,
    EXPENSE_ADJUSTMENT_REPOSITORY,
  ],
})
export class LedgerModule {}
