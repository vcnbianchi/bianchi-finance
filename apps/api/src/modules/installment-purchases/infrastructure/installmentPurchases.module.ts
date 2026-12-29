import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { CARD_PORT, CardsModule, type CardPort } from '../../cards/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TRANSACTION_PORT,
  TransactionsModule,
  type TransactionPort,
} from '../../transactions/index.js';
import {
  CleanupUserInstallmentPurchasesUseCase,
  CreateInstallmentPurchaseUseCase,
  DeleteInstallmentPurchaseUseCase,
  GetInstallmentPurchaseUseCase,
  ReassignInstallmentPurchaseCategoryUseCase,
} from '../application/use-cases/installmentPurchaseUseCases.js';
import type { InstallmentPurchaseRepository } from '../domain/repositories/installmentPurchaseRepository.js';
import { InstallmentPurchasesController } from '../presentation/controllers/installmentPurchases.controller.js';
import { InstallmentPurchasesEventSubscriber } from './installmentPurchasesEventSubscriber.js';
import { INSTALLMENT_PURCHASE_REPOSITORY } from './installmentPurchasesTokens.js';
import { DrizzleInstallmentPurchaseRepository } from './repositories/drizzleInstallmentPurchaseRepository.js';

@Module({
  imports: [CardsModule, StatementsModule, CategoriesModule, TransactionsModule],
  controllers: [InstallmentPurchasesController],
  providers: [
    {
      provide: INSTALLMENT_PURCHASE_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleInstallmentPurchaseRepository(uow),
    },
    {
      provide: GetInstallmentPurchaseUseCase,
      inject: [INSTALLMENT_PURCHASE_REPOSITORY, TRANSACTION_PORT, STATEMENT_PORT],
      useFactory: (
        repo: InstallmentPurchaseRepository,
        txPort: TransactionPort,
        stmtPort: StatementPort,
      ) => new GetInstallmentPurchaseUseCase(repo, txPort, stmtPort),
    },
    {
      provide: CreateInstallmentPurchaseUseCase,
      inject: [
        INSTALLMENT_PURCHASE_REPOSITORY,
        CARD_PORT,
        STATEMENT_PORT,
        CATEGORY_PORT,
        TRANSACTION_PORT,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        repo: InstallmentPurchaseRepository,
        cardPort: CardPort,
        stmtPort: StatementPort,
        catPort: CategoryPort,
        txPort: TransactionPort,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new CreateInstallmentPurchaseUseCase(
          repo,
          cardPort,
          stmtPort,
          catPort,
          txPort,
          uow,
          clock,
        ),
    },
    {
      provide: DeleteInstallmentPurchaseUseCase,
      inject: [INSTALLMENT_PURCHASE_REPOSITORY, TRANSACTION_PORT, STATEMENT_PORT, UNIT_OF_WORK],
      useFactory: (
        repo: InstallmentPurchaseRepository,
        txPort: TransactionPort,
        stmtPort: StatementPort,
        uow: UnitOfWork,
      ) => new DeleteInstallmentPurchaseUseCase(repo, txPort, stmtPort, uow),
    },
    {
      provide: ReassignInstallmentPurchaseCategoryUseCase,
      inject: [INSTALLMENT_PURCHASE_REPOSITORY, CLOCK],
      useFactory: (repo: InstallmentPurchaseRepository, clock: Clock) =>
        new ReassignInstallmentPurchaseCategoryUseCase(repo, clock),
    },
    {
      provide: CleanupUserInstallmentPurchasesUseCase,
      inject: [INSTALLMENT_PURCHASE_REPOSITORY],
      useFactory: (repo: InstallmentPurchaseRepository) =>
        new CleanupUserInstallmentPurchasesUseCase(repo),
    },
    InstallmentPurchasesEventSubscriber,
  ],
})
export class InstallmentPurchasesModule {}
