import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import { CLOCK, DRIZZLE_UNIT_OF_WORK } from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { USER_DIRECTORY_PORT, type UserDirectoryPort } from '../../auth/index.js';
import { CARD_PORT, CardsModule, type CardPort } from '../../cards/index.js';
import { StatementFlowRegistry } from '../application/ports/statementPort.js';
import {
  CleanupUserStatementsUseCase,
  EnsureInitialCardStatementUseCase,
  ListCardStatementsUseCase,
  StatementService,
} from '../application/use-cases/statementUseCases.js';
import type { StatementRepository } from '../domain/repositories/statementRepository.js';
import { StatementsController } from '../presentation/controllers/statements.controller.js';
import { DrizzleStatementRepository } from './repositories/drizzleStatementRepository.js';
import { StatementsEventSubscriber } from './statementsEventSubscriber.js';
import { STATEMENT_FLOW_REGISTRY, STATEMENT_PORT, STATEMENT_REPOSITORY } from './statementsTokens.js';

@Module({
  imports: [CardsModule],
  controllers: [StatementsController],
  providers: [
    { provide: STATEMENT_FLOW_REGISTRY, useClass: StatementFlowRegistry },
    {
      provide: STATEMENT_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleStatementRepository(uow),
    },
    {
      provide: StatementService,
      inject: [STATEMENT_REPOSITORY, CARD_PORT, STATEMENT_FLOW_REGISTRY, USER_DIRECTORY_PORT, CLOCK],
      useFactory: (
        repo: StatementRepository,
        cardPort: CardPort,
        flowRegistry: StatementFlowRegistry,
        userDirectoryPort: UserDirectoryPort,
        clock: Clock,
      ) => new StatementService(repo, cardPort, flowRegistry, userDirectoryPort, clock),
    },
    { provide: STATEMENT_PORT, useExisting: StatementService },
    {
      provide: ListCardStatementsUseCase,
      inject: [CARD_PORT, STATEMENT_REPOSITORY, StatementService],
      useFactory: (cardPort: CardPort, stmtRepo: StatementRepository, stmtService: StatementService) =>
        new ListCardStatementsUseCase(cardPort, stmtRepo, stmtService),
    },
    {
      provide: EnsureInitialCardStatementUseCase,
      inject: [STATEMENT_REPOSITORY],
      useFactory: (repo: StatementRepository) => new EnsureInitialCardStatementUseCase(repo),
    },
    {
      provide: CleanupUserStatementsUseCase,
      inject: [STATEMENT_REPOSITORY],
      useFactory: (repo: StatementRepository) => new CleanupUserStatementsUseCase(repo),
    },
    StatementsEventSubscriber,
  ],
  exports: [STATEMENT_PORT, STATEMENT_FLOW_REGISTRY],
})
export class StatementsModule {}
