import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import {
  AccountBalanceFlowRegistry,
  type AccountBalanceFlowProvider,
} from '../application/ports/accountPort.js';
import {
  AccountQueryService,
  ArchiveAccountUseCase,
  CleanupUserAccountsUseCase,
  CreateAccountUseCase,
  ListAccountsUseCase,
  UnarchiveAccountUseCase,
  UpdateAccountUseCase,
} from '../application/use-cases/accountUseCases.js';
import type { AccountRepository } from '../domain/repositories/accountRepository.js';
import { AccountsController } from '../presentation/controllers/accounts.controller.js';
import { AccountsEventSubscriber } from './accountsEventSubscriber.js';
import {
  ACCOUNT_BALANCE_FLOW_REGISTRY,
  ACCOUNT_PORT,
  ACCOUNT_REPOSITORY,
} from './accountsTokens.js';
import { DrizzleAccountRepository } from './repositories/drizzleAccountRepository.js';

@Module({
  controllers: [AccountsController],
  providers: [
    { provide: ACCOUNT_BALANCE_FLOW_REGISTRY, useClass: AccountBalanceFlowRegistry },
    {
      provide: ACCOUNT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleAccountRepository(uow),
    },
    {
      provide: AccountQueryService,
      inject: [ACCOUNT_REPOSITORY, ACCOUNT_BALANCE_FLOW_REGISTRY],
      useFactory: (repo: AccountRepository, flows: AccountBalanceFlowProvider) =>
        new AccountQueryService(repo, flows),
    },
    { provide: ACCOUNT_PORT, useExisting: AccountQueryService },
    {
      provide: ListAccountsUseCase,
      inject: [ACCOUNT_REPOSITORY, ACCOUNT_BALANCE_FLOW_REGISTRY],
      useFactory: (repo: AccountRepository, flows: AccountBalanceFlowProvider) =>
        new ListAccountsUseCase(repo, flows),
    },
    {
      provide: CreateAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, CLOCK],
      useFactory: (repo: AccountRepository, clock: Clock) => new CreateAccountUseCase(repo, clock),
    },
    {
      provide: UpdateAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, ACCOUNT_BALANCE_FLOW_REGISTRY, CLOCK],
      useFactory: (repo: AccountRepository, flows: AccountBalanceFlowProvider, clock: Clock) =>
        new UpdateAccountUseCase(repo, flows, clock),
    },
    {
      provide: ArchiveAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, ACCOUNT_BALANCE_FLOW_REGISTRY, CLOCK],
      useFactory: (repo: AccountRepository, flows: AccountBalanceFlowProvider, clock: Clock) =>
        new ArchiveAccountUseCase(repo, flows, clock),
    },
    {
      provide: UnarchiveAccountUseCase,
      inject: [ACCOUNT_REPOSITORY, ACCOUNT_BALANCE_FLOW_REGISTRY, CLOCK],
      useFactory: (repo: AccountRepository, flows: AccountBalanceFlowProvider, clock: Clock) =>
        new UnarchiveAccountUseCase(repo, flows, clock),
    },
    {
      provide: CleanupUserAccountsUseCase,
      inject: [ACCOUNT_REPOSITORY],
      useFactory: (repo: AccountRepository) => new CleanupUserAccountsUseCase(repo),
    },
    AccountsEventSubscriber,
  ],
  exports: [ACCOUNT_PORT, ACCOUNT_BALANCE_FLOW_REGISTRY],
})
export class AccountsModule {}
