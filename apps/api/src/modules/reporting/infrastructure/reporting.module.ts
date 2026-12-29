import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import { CLOCK } from '../../../shared/infrastructure/database/databaseTokens.js';
import { ACCOUNT_PORT, AccountsModule, type AccountPort } from '../../accounts/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import {
  SETTLEMENT_QUERY_PORT,
  SettlementsModule,
  type SettlementQueryPort,
} from '../../settlements/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TRANSACTION_SHARE_PORT,
  TransactionSharesModule,
  type TransactionSharePort,
} from '../../transaction-shares/index.js';
import {
  TRANSACTION_QUERY_PORT,
  TransactionsModule,
  type TransactionQueryPort,
} from '../../transactions/index.js';
import { GetDashboardUseCase } from '../application/use-cases/getDashboardUseCase.js';
import { DashboardController } from '../presentation/controllers/dashboard.controller.js';

@Module({
  imports: [
    AccountsModule,
    CategoriesModule,
    StatementsModule,
    TransactionsModule,
    TransactionSharesModule,
    SettlementsModule,
  ],
  controllers: [DashboardController],
  providers: [
    {
      provide: GetDashboardUseCase,
      inject: [
        ACCOUNT_PORT,
        CATEGORY_PORT,
        STATEMENT_PORT,
        TRANSACTION_QUERY_PORT,
        TRANSACTION_SHARE_PORT,
        SETTLEMENT_QUERY_PORT,
        CLOCK,
      ],
      useFactory: (
        accountPort: AccountPort,
        categoryPort: CategoryPort,
        statementPort: StatementPort,
        transactionQueryPort: TransactionQueryPort,
        transactionSharePort: TransactionSharePort,
        settlementQueryPort: SettlementQueryPort,
        clock: Clock,
      ) =>
        new GetDashboardUseCase(
          accountPort,
          categoryPort,
          statementPort,
          transactionQueryPort,
          transactionSharePort,
          settlementQueryPort,
          clock,
        ),
    },
  ],
})
export class ReportingModule {}
