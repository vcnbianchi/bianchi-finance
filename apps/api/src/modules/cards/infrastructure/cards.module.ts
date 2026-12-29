import { Module } from '@nestjs/common';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import {
  ArchiveCardUseCase,
  CardQueryService,
  CleanupUserCardsUseCase,
  CreateCardUseCase,
  ListCardsUseCase,
  UnarchiveCardUseCase,
  UpdateCardUseCase,
} from '../application/use-cases/cardUseCases.js';
import type { CardRepository } from '../domain/repositories/cardRepository.js';
import { CardsController } from '../presentation/controllers/cards.controller.js';
import { CardsEventSubscriber } from './cardsEventSubscriber.js';
import { CARD_PORT, CARD_REPOSITORY } from './cardsTokens.js';
import { DrizzleCardRepository } from './repositories/drizzleCardRepository.js';

@Module({
  controllers: [CardsController],
  providers: [
    {
      provide: CARD_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleCardRepository(uow),
    },
    {
      provide: CardQueryService,
      inject: [CARD_REPOSITORY],
      useFactory: (repo: CardRepository) => new CardQueryService(repo),
    },
    { provide: CARD_PORT, useExisting: CardQueryService },
    {
      provide: ListCardsUseCase,
      inject: [CARD_REPOSITORY],
      useFactory: (repo: CardRepository) => new ListCardsUseCase(repo),
    },
    {
      provide: CreateCardUseCase,
      inject: [CARD_REPOSITORY, UNIT_OF_WORK, DOMAIN_EVENT_BUS, CLOCK],
      useFactory: (
        repo: CardRepository,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) => new CreateCardUseCase(repo, uow, eventBus, clock),
    },
    {
      provide: UpdateCardUseCase,
      inject: [CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CardRepository, clock: Clock) => new UpdateCardUseCase(repo, clock),
    },
    {
      provide: ArchiveCardUseCase,
      inject: [CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CardRepository, clock: Clock) => new ArchiveCardUseCase(repo, clock),
    },
    {
      provide: UnarchiveCardUseCase,
      inject: [CARD_REPOSITORY, CLOCK],
      useFactory: (repo: CardRepository, clock: Clock) => new UnarchiveCardUseCase(repo, clock),
    },
    {
      provide: CleanupUserCardsUseCase,
      inject: [CARD_REPOSITORY],
      useFactory: (repo: CardRepository) => new CleanupUserCardsUseCase(repo),
    },
    CardsEventSubscriber,
  ],
  exports: [CARD_PORT],
})
export class CardsModule {}
