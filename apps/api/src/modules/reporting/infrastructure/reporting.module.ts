import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import { CLOCK } from '../../../shared/infrastructure/database/databaseTokens.js';
import { LEDGER_QUERY_PORT, LedgerModule, type LedgerQueryPort } from '../../ledger/index.js';
import { SHARING_QUERY_PORT, SharingModule, type SharingQueryPort } from '../../sharing/index.js';
import { GetDashboardUseCase } from '../application/use-cases/getDashboardUseCase.js';
import { DashboardController } from '../presentation/controllers/dashboard.controller.js';

@Module({
  imports: [LedgerModule, SharingModule],
  controllers: [DashboardController],
  providers: [
    {
      provide: GetDashboardUseCase,
      inject: [LEDGER_QUERY_PORT, SHARING_QUERY_PORT, CLOCK],
      useFactory: (
        ledgerQueryPort: LedgerQueryPort,
        sharingQueryPort: SharingQueryPort,
        clock: Clock,
      ) => new GetDashboardUseCase(ledgerQueryPort, sharingQueryPort, clock),
    },
  ],
})
export class ReportingModule {}
