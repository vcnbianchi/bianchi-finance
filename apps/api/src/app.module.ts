import { Module, type DynamicModule } from '@nestjs/common';
import type { Pool } from 'pg';
import { DashboardBffModule } from './bff/dashboard/index.js';
import type { DatabaseClient } from './db/client.js';
import { AccountsModule } from './modules/accounts/index.js';
import { AuditModule } from './modules/audit/index.js';
import { AuthModule, type AuthModuleConfig } from './modules/auth/index.js';
import { CardsModule } from './modules/cards/index.js';
import { CategoriesModule } from './modules/categories/index.js';
import { ExpenseAdjustmentsModule } from './modules/expense-adjustments/index.js';
import {
  ImportBatchesModule,
  type ImportBatchesModuleOptions,
} from './modules/import-batches/index.js';
import {
  ImportedDocumentsModule,
  type ImportedDocumentsModuleOptions,
} from './modules/imported-documents/index.js';
import { InstallmentPurchasesModule } from './modules/installment-purchases/index.js';
import { SettlementsModule } from './modules/settlements/index.js';
import { StatementsModule } from './modules/statements/index.js';
import { TransactionSharesModule } from './modules/transaction-shares/index.js';
import { TransactionsModule } from './modules/transactions/index.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { HealthController } from './shared/presentation/controllers/health.controller.js';

export interface AppModuleOptions {
  pool: Pool;
  db?: DatabaseClient['db'];
  auth: AuthModuleConfig;
  importedDocuments?: ImportedDocumentsModuleOptions;
  importBatches?: ImportBatchesModuleOptions;
}

@Module({})
export class AppModule {
  public static forRoot(options: AppModuleOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot({ pool: options.pool, db: options.db }),
        AuditModule,
        AuthModule.forRoot(options.auth),
        AccountsModule,
        CardsModule,
        CategoriesModule,
        StatementsModule,
        TransactionsModule,
        InstallmentPurchasesModule,
        ExpenseAdjustmentsModule,
        ImportedDocumentsModule.forRoot(options.importedDocuments),
        ImportBatchesModule.forRoot(options.importBatches),
        TransactionSharesModule,
        SettlementsModule,
        DashboardBffModule,
      ],
      controllers: [HealthController],
    };
  }
}
