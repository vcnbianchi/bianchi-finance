import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import { USER_DIRECTORY_PORT, type UserDirectoryPort } from '../../auth/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import {
  TRANSACTION_PORT,
  TransactionsModule,
  type TransactionPort,
} from '../../transactions/index.js';
import { ParticipantRemovalGuardRegistry } from '../application/ports/participantRemovalGuardPort.js';
import { SharedTransactionLoader } from '../application/services/sharedTransactionLoader.js';
import { TransactionSharePortService } from '../application/services/transactionSharePortService.js';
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
  ListPendingShareInvitationsUseCase,
  RespondToShareInvitationUseCase,
  ShareTransactionUseCase,
} from '../application/use-cases/shareInvitationUseCases.js';
import {
  AnonymizeUserSharesOnAccountDeletionUseCase,
  ApplySharedExpenseAdjustmentUseCase,
  LinkPendingInvitationsOnUserRegisteredUseCase,
  ReassignShareCategoryUseCase,
  SyncOwnerShareCategoryUseCase,
} from '../application/use-cases/transactionShareEventUseCases.js';
import type { TransactionShareRepository } from '../domain/repositories/transactionShareRepository.js';
import { ShareInvitationsController } from '../presentation/controllers/shareInvitations.controller.js';
import { SharedTransactionsController } from '../presentation/controllers/sharedTransactions.controller.js';
import {
  TransactionSharesCategoryUsageAdapter,
  TransactionSharesDeletionGuardAdapter,
} from './adapters/transactionSharesAdapters.js';
import { DrizzleTransactionShareRepository } from './repositories/drizzleTransactionShareRepository.js';
import { TransactionSharesEventSubscriber } from './transactionSharesEventSubscriber.js';
import {
  PARTICIPANT_REMOVAL_GUARD_REGISTRY,
  TRANSACTION_SHARE_PORT,
  TRANSACTION_SHARE_REPOSITORY,
} from './transactionSharesTokens.js';

@Module({
  imports: [CategoriesModule, StatementsModule, TransactionsModule],
  controllers: [ShareInvitationsController, SharedTransactionsController],
  providers: [
    {
      provide: PARTICIPANT_REMOVAL_GUARD_REGISTRY,
      useFactory: () => new ParticipantRemovalGuardRegistry(),
    },
    {
      provide: TRANSACTION_SHARE_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleTransactionShareRepository(uow),
    },
    {
      provide: TransactionSharePortService,
      inject: [TRANSACTION_SHARE_REPOSITORY],
      useFactory: (shareRepo: TransactionShareRepository) =>
        new TransactionSharePortService(shareRepo),
    },
    {
      provide: TRANSACTION_SHARE_PORT,
      useExisting: TransactionSharePortService,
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
        PARTICIPANT_REMOVAL_GUARD_REGISTRY,
        TRANSACTION_PORT,
        AUDIT_LOG_PORT,
        SharedTransactionLoader,
        UNIT_OF_WORK,
        CLOCK,
      ],
      useFactory: (
        shareRepo: TransactionShareRepository,
        removalGuardRegistry: ParticipantRemovalGuardRegistry,
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        loader: SharedTransactionLoader,
        uow: UnitOfWork,
        clock: Clock,
      ) =>
        new RemoveSharedParticipantUseCase(
          shareRepo,
          removalGuardRegistry,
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
      provide: AnonymizeUserSharesOnAccountDeletionUseCase,
      inject: [TRANSACTION_SHARE_REPOSITORY, TRANSACTION_PORT, AUDIT_LOG_PORT, CLOCK],
      useFactory: (
        shareRepo: TransactionShareRepository,
        txPort: TransactionPort,
        auditLog: AuditLogPort,
        clock: Clock,
      ) => new AnonymizeUserSharesOnAccountDeletionUseCase(shareRepo, txPort, auditLog, clock),
    },
    {
      provide: TransactionSharesCategoryUsageAdapter,
      inject: [TRANSACTION_SHARE_REPOSITORY, TRANSACTION_PORT],
      useFactory: (shareRepo: TransactionShareRepository, txPort: TransactionPort) =>
        new TransactionSharesCategoryUsageAdapter(shareRepo, txPort),
    },
    {
      provide: TransactionSharesDeletionGuardAdapter,
      inject: [TRANSACTION_SHARE_REPOSITORY],
      useFactory: (shareRepo: TransactionShareRepository) =>
        new TransactionSharesDeletionGuardAdapter(shareRepo),
    },
    TransactionSharesEventSubscriber,
  ],
  exports: [TRANSACTION_SHARE_PORT, PARTICIPANT_REMOVAL_GUARD_REGISTRY],
})
export class TransactionSharesModule {}
