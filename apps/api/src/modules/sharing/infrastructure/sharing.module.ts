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
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import { USER_DIRECTORY_PORT, type UserDirectoryPort } from '../../auth/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TRANSACTION_PORT,
  TransactionsModule,
  type TransactionPort,
} from '../../transactions/index.js';
import { SharedTransactionLoader } from '../application/services/sharedTransactionLoader.js';
import { SharingQueryService } from '../application/services/sharingQueryService.js';
import {
  CancelSharedTransactionUseCase,
  GetSharedTransactionUseCase,
  ListSharedTransactionAuditUseCase,
  ListSharedTransactionsUseCase,
  ReconfirmSharedTransactionUseCase,
  RemoveSharedParticipantUseCase,
  UpdateMyShareMetadataUseCase,
  UpdateSharedTransactionUseCase,
} from '../application/use-cases/manageSharedTransactionUseCases.js';
import {
  CreateSettlementUseCase,
  ListSharedBalancesAndSettlementsUseCase,
  ParticipantBalanceService,
  UpdateMySettlementAccountUseCase,
} from '../application/use-cases/settlementUseCases.js';
import {
  ListPendingShareInvitationsUseCase,
  RespondToShareInvitationUseCase,
  ShareTransactionUseCase,
} from '../application/use-cases/shareInvitationUseCases.js';
import {
  AnonymizeUserSharingOnAccountDeletionUseCase,
  ApplySharedExpenseAdjustmentUseCase,
  LinkPendingInvitationsOnUserRegisteredUseCase,
  ReassignShareCategoryUseCase,
  SyncOwnerShareCategoryUseCase,
} from '../application/use-cases/sharingEventUseCases.js';
import type { SettlementRepository } from '../domain/repositories/settlementRepository.js';
import type { TransactionShareRepository } from '../domain/repositories/transactionShareRepository.js';
import { SettlementsController } from '../presentation/controllers/settlements.controller.js';
import { SharedTransactionsController } from '../presentation/controllers/sharedTransactions.controller.js';
import { ShareInvitationsController } from '../presentation/controllers/shareInvitations.controller.js';
import {
  SharingAccountFlowAdapter,
  SharingCategoryUsageAdapter,
  SharingTransactionDeletionGuardAdapter,
} from './adapters/sharingLedgerPortAdapters.js';
import { DrizzleSettlementRepository } from './repositories/drizzleSettlementRepository.js';
import { DrizzleTransactionShareRepository } from './repositories/drizzleTransactionShareRepository.js';
import { SharingEventSubscriber } from './sharingEventSubscriber.js';
import {
  SETTLEMENT_REPOSITORY,
  SHARING_QUERY_PORT,
  TRANSACTION_SHARE_REPOSITORY,
} from './sharingTokens.js';

@Module({
  imports: [AccountsModule, CategoriesModule, StatementsModule, TransactionsModule],
  controllers: [
    ShareInvitationsController,
    SharedTransactionsController,
    SettlementsController,
  ],
  providers: [
    {
      provide: TRANSACTION_SHARE_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleTransactionShareRepository(uow),
    },
    {
      provide: SETTLEMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleSettlementRepository(uow),
    },
    {
      provide: SharedTransactionLoader,
      inject: [TRANSACTION_SHARE_REPOSITORY, TRANSACTION_PORT, USER_DIRECTORY_PORT],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
      ) => new SharedTransactionLoader(shareRepo, txPort, userDirectory),
    },
    {
      provide: ParticipantBalanceService,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        SETTLEMENT_REPOSITORY,
        TRANSACTION_PORT,
        USER_DIRECTORY_PORT,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        settlementRepo: SettlementRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
      ) => new ParticipantBalanceService(shareRepo, settlementRepo, txPort, userDirectory),
    },
    {
      provide: SharingQueryService,
      inject: [TRANSACTION_SHARE_REPOSITORY, ParticipantBalanceService],
      useFactory: (
        shareRepo: TransactionShareRepository,
        balanceService: ParticipantBalanceService,
      ) => new SharingQueryService(shareRepo, balanceService),
    },
    {
      provide: SHARING_QUERY_PORT,
      useExisting: SharingQueryService,
    },
    {
      provide: ShareTransactionUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        TRANSACTION_PORT,
        USER_DIRECTORY_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new ShareTransactionUseCase(
          shareRepo,
          txPort,
          userDirectory,
          auditLog,
          loader,
          uow,
          clock,
        ),
    },
    {
      provide: ListPendingShareInvitationsUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, SharedTransactionLoader],
      useFactory: (shareRepo: TransactionShareRepository, loader: SharedTransactionLoader) =>
        new ListPendingShareInvitationsUseCase(shareRepo, loader),
    },
    {
      provide: RespondToShareInvitationUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        TRANSACTION_PORT,
        USER_DIRECTORY_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new RespondToShareInvitationUseCase(
          shareRepo,
          txPort,
          userDirectory,
          auditLog,
          loader,
          uow,
          clock,
        ),
    },
    {
      provide: ListSharedTransactionsUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, SharedTransactionLoader],
      useFactory: (shareRepo: TransactionShareRepository, loader: SharedTransactionLoader) =>
        new ListSharedTransactionsUseCase(shareRepo, loader),
    },
    {
      provide: GetSharedTransactionUseCase,
      inject: [SharedTransactionLoader],
      useFactory: (loader: SharedTransactionLoader) => new GetSharedTransactionUseCase(loader),
    },
    {
      provide: ListSharedTransactionAuditUseCase,
      inject: [SharedTransactionLoader, AUDIT_LOG_PORT, USER_DIRECTORY_PORT],
      useFactory: (
        loader: SharedTransactionLoader,
        auditLog: AuditLogPort,
        userDirectory: UserDirectoryPort,
      ) => new ListSharedTransactionAuditUseCase(loader, auditLog, userDirectory),
    },
    {
      provide: UpdateSharedTransactionUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        TRANSACTION_PORT,
        STATEMENT_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        stmtPort: StatementPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new UpdateSharedTransactionUseCase(
          shareRepo,
          txPort,
          stmtPort,
          auditLog,
          loader,
          uow,
          clock,
        ),
    },
    {
      provide: ReconfirmSharedTransactionUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        TRANSACTION_PORT,
        USER_DIRECTORY_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        userDirectory: UserDirectoryPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new ReconfirmSharedTransactionUseCase(
          shareRepo,
          txPort,
          userDirectory,
          auditLog,
          loader,
          uow,
          clock,
        ),
    },
    {
      provide: RemoveSharedParticipantUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        SETTLEMENT_REPOSITORY,
        TRANSACTION_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        settlementRepo: SettlementRepository,
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new RemoveSharedParticipantUseCase(
          shareRepo,
          settlementRepo,
          txPort,
          auditLog,
          loader,
          uow,
          clock,
        ),
    },
    {
      provide: CancelSharedTransactionUseCase,
      inject: [TRANSACTION_PORT, AUDIT_LOG_PORT, SharedTransactionLoader, UNIT_OF_WORK, CLOCK],
      useFactory: (
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) => new CancelSharedTransactionUseCase(txPort, auditLog, loader, uow, clock),
    },
    {
      provide: UpdateMyShareMetadataUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        CATEGORY_PORT,
        TRANSACTION_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        categoryPort: CategoryPort,
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new UpdateMyShareMetadataUseCase(
          shareRepo,
          categoryPort,
          txPort,
          auditLog,
          loader,
          uow,
          clock,
        ),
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
        TRANSACTION_SHARE_REPOSITORY,
        SETTLEMENT_REPOSITORY,
        ACCOUNT_PORT,
        TRANSACTION_PORT,
        ParticipantBalanceService,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        settlementRepo: SettlementRepository,
        accountPort: AccountPort,
        txPort: TransactionPort,
        balanceService: ParticipantBalanceService,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new CreateSettlementUseCase(
          shareRepo,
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
      provide: LinkPendingInvitationsOnUserRegisteredUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, CLOCK],
      useFactory: (shareRepo: TransactionShareRepository, clock: Clock) =>
        new LinkPendingInvitationsOnUserRegisteredUseCase(shareRepo, clock),
    },
    {
      provide: SyncOwnerShareCategoryUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, CLOCK],
      useFactory: (shareRepo: TransactionShareRepository, clock: Clock) =>
        new SyncOwnerShareCategoryUseCase(shareRepo, clock),
    },
    {
      provide: ReassignShareCategoryUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, CLOCK],
      useFactory: (shareRepo: TransactionShareRepository, clock: Clock) =>
        new ReassignShareCategoryUseCase(shareRepo, clock),
    },
    {
      provide: ApplySharedExpenseAdjustmentUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, USER_DIRECTORY_PORT, AUDIT_LOG_PORT, CLOCK],
      useFactory: (
        shareRepo: TransactionShareRepository,
        userDirectory: UserDirectoryPort,
        auditLog: AuditLogPort,
        clock: Clock,
      ) => new ApplySharedExpenseAdjustmentUseCase(shareRepo, userDirectory, auditLog, clock),
    },
    {
      provide: AnonymizeUserSharingOnAccountDeletionUseCase,
      inject: [
        TRANSACTION_SHARE_REPOSITORY,
        SETTLEMENT_REPOSITORY,
        TRANSACTION_PORT,
        AUDIT_LOG_PORT,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        settlementRepo: SettlementRepository,
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        clock: Clock,
      ) =>
        new AnonymizeUserSharingOnAccountDeletionUseCase(
          shareRepo,
          settlementRepo,
          txPort,
          auditLog,
          clock,
        ),
    },
    {
      provide: SharingAccountFlowAdapter,
      inject: [SETTLEMENT_REPOSITORY],
      useFactory: (settlementRepo: SettlementRepository) =>
        new SharingAccountFlowAdapter(settlementRepo),
    },
    {
      provide: SharingCategoryUsageAdapter,
      inject: [TRANSACTION_SHARE_REPOSITORY, TRANSACTION_PORT],
      useFactory: (shareRepo: TransactionShareRepository, txPort: TransactionPort) =>
        new SharingCategoryUsageAdapter(shareRepo, txPort),
    },
    {
      provide: SharingTransactionDeletionGuardAdapter,
      inject: [TRANSACTION_SHARE_REPOSITORY],
      useFactory: (shareRepo: TransactionShareRepository) =>
        new SharingTransactionDeletionGuardAdapter(shareRepo),
    },
    SharingEventSubscriber,
  ],
  exports: [SHARING_QUERY_PORT],
})
export class SharingModule {}
