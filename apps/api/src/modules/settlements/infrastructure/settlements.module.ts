import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { ACCOUNT_PORT, AccountsModule, type AccountPort } from '../../accounts/index.js';
import { USER_DIRECTORY_PORT, type UserDirectoryPort } from '../../auth/index.js';
import {
  TRANSACTION_SHARE_PORT,
  TransactionSharesModule,
  type TransactionSharePort,
} from '../../transaction-shares/index.js';
import {
  TRANSACTION_PORT,
  TransactionsModule,
  type TransactionPort,
} from '../../transactions/index.js';
import { AnonymizeUserSettlementsOnAccountDeletionUseCase } from '../application/use-cases/anonymizeUserSettlementsUseCase.js';
import {
  CreateSettlementUseCase,
  ListSharedBalancesAndSettlementsUseCase,
  ParticipantBalanceService,
  UpdateMySettlementAccountUseCase,
} from '../application/use-cases/settlementUseCases.js';
import type { SettlementRepository } from '../domain/repositories/settlementRepository.js';
import { SettlementsController } from '../presentation/controllers/settlements.controller.js';
import {
  SettlementsAccountFlowAdapter,
  SettlementsParticipantRemovalGuardAdapter,
} from './adapters/settlementsAdapters.js';
import { DrizzleSettlementRepository } from './repositories/drizzleSettlementRepository.js';
import { SettlementsEventSubscriber } from './settlementsEventSubscriber.js';
import { SETTLEMENT_QUERY_PORT, SETTLEMENT_REPOSITORY } from './settlementsTokens.js';

@Module({
  imports: [AccountsModule, TransactionsModule, TransactionSharesModule],
  controllers: [SettlementsController],
  providers: [
    {
      provide: SETTLEMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleSettlementRepository(uow),
    },
    {
      provide: ParticipantBalanceService,
      inject: [
        TRANSACTION_SHARE_PORT,
        SETTLEMENT_REPOSITORY,
        TRANSACTION_PORT,
        USER_DIRECTORY_PORT,
      ],
      useFactory: (
        transactionSharePort: TransactionSharePort,
        settlementRepo: SettlementRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
      ) =>
        new ParticipantBalanceService(
          transactionSharePort,
          settlementRepo,
          txPort,
          userDirectory,
        ),
    },
    {
      provide: SETTLEMENT_QUERY_PORT,
      useExisting: ParticipantBalanceService,
    },
    {
      provide: ListSharedBalancesAndSettlementsUseCase,
      inject: [SETTLEMENT_REPOSITORY, ParticipantBalanceService],
      useFactory: (
        settlementRepo: SettlementRepository,
        balanceService: ParticipantBalanceService,
      ) => new ListSharedBalancesAndSettlementsUseCase(settlementRepo, balanceService),
    },
    {
      provide: CreateSettlementUseCase,
      inject: [
        TRANSACTION_SHARE_PORT,
        SETTLEMENT_REPOSITORY,
        ACCOUNT_PORT,
        TRANSACTION_PORT,
        ParticipantBalanceService,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        transactionSharePort: TransactionSharePort,
        settlementRepo: SettlementRepository,
        accountPort: AccountPort,
        txPort: TransactionPort,
        balanceService: ParticipantBalanceService,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new CreateSettlementUseCase(
          transactionSharePort,
          settlementRepo,
          accountPort,
          txPort,
          balanceService,
          uow,
          clock,
        ),
    },
    {
      provide: UpdateMySettlementAccountUseCase,
      inject: [SETTLEMENT_REPOSITORY, ACCOUNT_PORT, ParticipantBalanceService, UNIT_OF_WORK],
      useFactory: (
        settlementRepo: SettlementRepository,
        accountPort: AccountPort,
        balanceService: ParticipantBalanceService,
        uow: UnitOfWork,
      ) => new UpdateMySettlementAccountUseCase(settlementRepo, accountPort, balanceService, uow),
    },
    {
      provide: AnonymizeUserSettlementsOnAccountDeletionUseCase,
      inject: [SETTLEMENT_REPOSITORY],
      useFactory: (settlementRepo: SettlementRepository) =>
        new AnonymizeUserSettlementsOnAccountDeletionUseCase(settlementRepo),
    },
    {
      provide: SettlementsAccountFlowAdapter,
      inject: [SETTLEMENT_REPOSITORY],
      useFactory: (settlementRepo: SettlementRepository) =>
        new SettlementsAccountFlowAdapter(settlementRepo),
    },
    {
      provide: SettlementsParticipantRemovalGuardAdapter,
      inject: [SETTLEMENT_REPOSITORY],
      useFactory: (settlementRepo: SettlementRepository) =>
        new SettlementsParticipantRemovalGuardAdapter(settlementRepo),
    },
    SettlementsEventSubscriber,
  ],
  exports: [SETTLEMENT_QUERY_PORT],
})
export class SettlementsModule {}
