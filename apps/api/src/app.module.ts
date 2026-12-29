import { Module, type DynamicModule } from '@nestjs/common';
import type { Pool } from 'pg';
import type { DatabaseClient } from './db/client.js';
import { AccountsModule } from './modules/accounts/index.js';
import { AuditModule } from './modules/audit/index.js';
import { AuthModule, type AuthModuleConfig } from './modules/auth/index.js';
import { CardsModule } from './modules/cards/index.js';
import { CategoriesModule } from './modules/categories/index.js';
import {
  DocumentsModule,
  type DocumentsModuleOptions,
} from './modules/documents/index.js';
import { ExpenseAdjustmentsModule } from './modules/expense-adjustments/index.js';
import { InstallmentPurchasesModule } from './modules/installment-purchases/index.js';
import { ReportingModule } from './modules/reporting/index.js';
import { SharingModule } from './modules/sharing/index.js';
import { StatementsModule } from './modules/statements/index.js';
import { TransactionsModule } from './modules/transactions/index.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { HealthController } from './shared/presentation/controllers/health.controller.js';

export interface AppModuleOptions {
  pool: Pool;
  db?: DatabaseClient['db'];
  auth: AuthModuleConfig;
  documents?: DocumentsModuleOptions;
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
        DocumentsModule.forRoot(options.documents),
        SharingModule,
        ReportingModule,
      ],
      controllers: [HealthController],
    };
  }
}
