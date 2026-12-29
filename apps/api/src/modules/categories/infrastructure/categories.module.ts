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
  CategoryUsageRegistry,
  type CategoryUsageProvider,
} from '../application/ports/categoryPort.js';
import {
  ArchiveCategoryUseCase,
  CategoryQueryService,
  CleanupUserCategoriesUseCase,
  CreateCategoryUseCase,
  DeleteCategoryUseCase,
  ListCategoriesUseCase,
  RenameCategoryUseCase,
  SeedDefaultCategoriesUseCase,
  UnarchiveCategoryUseCase,
} from '../application/use-cases/categoryUseCases.js';
import type { CategoryRepository } from '../domain/repositories/categoryRepository.js';
import { CategoriesController } from '../presentation/controllers/categories.controller.js';
import { CategoriesEventSubscriber } from './categoriesEventSubscriber.js';
import {
  CATEGORY_PORT,
  CATEGORY_REPOSITORY,
  CATEGORY_USAGE_REGISTRY,
} from './categoriesTokens.js';
import { DrizzleCategoryRepository } from './repositories/drizzleCategoryRepository.js';

@Module({
  controllers: [CategoriesController],
  providers: [
    { provide: CATEGORY_USAGE_REGISTRY, useClass: CategoryUsageRegistry },
    {
      provide: CATEGORY_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (uow: DrizzleUnitOfWork) => new DrizzleCategoryRepository(uow),
    },
    {
      provide: CategoryQueryService,
      inject: [CATEGORY_REPOSITORY],
      useFactory: (repo: CategoryRepository) => new CategoryQueryService(repo),
    },
    { provide: CATEGORY_PORT, useExisting: CategoryQueryService },
    {
      provide: SeedDefaultCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY, CLOCK],
      useFactory: (repo: CategoryRepository, clock: Clock) =>
        new SeedDefaultCategoriesUseCase(repo, clock),
    },
    {
      provide: ListCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY, CATEGORY_USAGE_REGISTRY],
      useFactory: (repo: CategoryRepository, usage: CategoryUsageProvider) =>
        new ListCategoriesUseCase(repo, usage),
    },
    {
      provide: CreateCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CLOCK],
      useFactory: (repo: CategoryRepository, clock: Clock) =>
        new CreateCategoryUseCase(repo, clock),
    },
    {
      provide: RenameCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CATEGORY_USAGE_REGISTRY, CLOCK],
      useFactory: (repo: CategoryRepository, usage: CategoryUsageProvider, clock: Clock) =>
        new RenameCategoryUseCase(repo, usage, clock),
    },
    {
      provide: ArchiveCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CATEGORY_USAGE_REGISTRY, CLOCK],
      useFactory: (repo: CategoryRepository, usage: CategoryUsageProvider, clock: Clock) =>
        new ArchiveCategoryUseCase(repo, usage, clock),
    },
    {
      provide: UnarchiveCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CATEGORY_USAGE_REGISTRY, CLOCK],
      useFactory: (repo: CategoryRepository, usage: CategoryUsageProvider, clock: Clock) =>
        new UnarchiveCategoryUseCase(repo, usage, clock),
    },
    {
      provide: DeleteCategoryUseCase,
      inject: [CATEGORY_REPOSITORY, CATEGORY_USAGE_REGISTRY, UNIT_OF_WORK, DOMAIN_EVENT_BUS, CLOCK],
      useFactory: (
        repo: CategoryRepository,
        usage: CategoryUsageProvider,
        uow: UnitOfWork,
        eventBus: DomainEventBus,
        clock: Clock,
      ) => new DeleteCategoryUseCase(repo, usage, uow, eventBus, clock),
    },
    {
      provide: CleanupUserCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY],
      useFactory: (repo: CategoryRepository) => new CleanupUserCategoriesUseCase(repo),
    },
    CategoriesEventSubscriber,
  ],
  exports: [CATEGORY_PORT, CATEGORY_USAGE_REGISTRY],
})
export class CategoriesModule {}
