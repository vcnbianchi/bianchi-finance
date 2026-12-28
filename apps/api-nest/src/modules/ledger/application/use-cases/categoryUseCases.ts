import { DEFAULT_CATEGORY_NAMES, type CategoryDto } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { Category } from '../../domain/entities/category.js';
import {
  LEDGER_CATEGORY_DELETED_EVENT,
  type LedgerCategoryDeletedEvent,
} from '../../domain/events/ledgerEvents.js';
import type { CategoryRepository } from '../../domain/repositories/categoryRepository.js';
import type { InstallmentPurchaseRepository } from '../../domain/repositories/installmentPurchaseRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import type { SharedTransactionGuardPort } from '../ports/sharedTransactionGuardPort.js';

function toCategoryDto(category: Category, transactionCount = 0): CategoryDto {
  return {
    id: category.id,
    name: category.name,
    isDefault: category.isDefault,
    transactionCount,
    archivedAt: category.archivedAt ? category.archivedAt.toISOString() : null,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

async function getCombinedCategoryUsageMap(
  transactionRepository: TransactionRepository,
  sharedGuard: SharedTransactionGuardPort,
  ownerUserId: string,
  categoryId?: string,
): Promise<Map<string, number>> {
  const [ledgerCounts, externalCounts] = await Promise.all([
    transactionRepository.countActiveByCategory(ownerUserId, categoryId),
    sharedGuard.getExternalCategoryUsageCounts(ownerUserId, categoryId, true),
  ]);

  const merged = new Map<string, number>(ledgerCounts);
  for (const [id, count] of externalCounts.entries()) {
    merged.set(id, (merged.get(id) ?? 0) + count);
  }
  return merged;
}

export class SeedDefaultCategoriesUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string): Promise<void> {
    const now = this.clock.now();
    const defaults = DEFAULT_CATEGORY_NAMES.map((name) =>
      Category.create({ ownerUserId, name, isDefault: true, now }),
    );
    await this.categoryRepository.createMany(defaults);
  }
}

export class ListCategoriesUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly sharedGuard: SharedTransactionGuardPort,
  ) {}

  public async execute(ownerUserId: string): Promise<CategoryDto[]> {
    const [categories, counts] = await Promise.all([
      this.categoryRepository.findAllByOwner(ownerUserId),
      getCombinedCategoryUsageMap(this.transactionRepository, this.sharedGuard, ownerUserId),
    ]);

    return categories.map((cat) => toCategoryDto(cat, counts.get(cat.id) ?? 0));
  }
}

export class CreateCategoryUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, name: string): Promise<CategoryDto> {
    const category = Category.create({
      ownerUserId,
      name,
      isDefault: false,
      now: this.clock.now(),
    });
    const created = await this.categoryRepository.create(category);
    return toCategoryDto(created, 0);
  }
}

export class RenameCategoryUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly sharedGuard: SharedTransactionGuardPort,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, categoryId: string, name: string): Promise<CategoryDto> {
    const existing = await this.categoryRepository.findByIdAndOwner(categoryId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Categoria não encontrada.', 'CATEGORY_NOT_FOUND');
    }

    const saved = await this.categoryRepository.save(existing.rename(name, this.clock.now()));
    const counts = await getCombinedCategoryUsageMap(
      this.transactionRepository,
      this.sharedGuard,
      ownerUserId,
      saved.id,
    );
    return toCategoryDto(saved, counts.get(saved.id) ?? 0);
  }
}

export class ArchiveCategoryUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly sharedGuard: SharedTransactionGuardPort,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, categoryId: string): Promise<CategoryDto> {
    const existing = await this.categoryRepository.findByIdAndOwner(categoryId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Categoria não encontrada.', 'CATEGORY_NOT_FOUND');
    }

    const saved = await this.categoryRepository.save(existing.archive(this.clock.now()));
    const counts = await getCombinedCategoryUsageMap(
      this.transactionRepository,
      this.sharedGuard,
      ownerUserId,
      saved.id,
    );
    return toCategoryDto(saved, counts.get(saved.id) ?? 0);
  }
}

export class UnarchiveCategoryUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly sharedGuard: SharedTransactionGuardPort,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, categoryId: string): Promise<CategoryDto> {
    const existing = await this.categoryRepository.findByIdAndOwner(categoryId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Categoria não encontrada.', 'CATEGORY_NOT_FOUND');
    }

    const saved = await this.categoryRepository.save(existing.unarchive(this.clock.now()));
    const counts = await getCombinedCategoryUsageMap(
      this.transactionRepository,
      this.sharedGuard,
      ownerUserId,
      saved.id,
    );
    return toCategoryDto(saved, counts.get(saved.id) ?? 0);
  }
}

export interface DeleteCategoryInput {
  ownerUserId: string;
  categoryId: string;
  replacementCategoryId?: string;
  uncategorize?: boolean;
}

export class DeleteCategoryUseCase {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly installmentPurchaseRepository: InstallmentPurchaseRepository,
    private readonly sharedGuard: SharedTransactionGuardPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: DeleteCategoryInput): Promise<void> {
    const replacementId = input.replacementCategoryId;
    const uncategorize = input.uncategorize === true;

    if (replacementId && uncategorize) {
      throw new ValidationError(
        'Escolha reatribuir para outra categoria ou manter como "Sem categoria", não ambos.',
        'INVALID_CATEGORY_DELETE_OPTIONS',
      );
    }

    if (replacementId && replacementId === input.categoryId) {
      throw new ValidationError(
        'A categoria substituta deve ser diferente da categoria excluída.',
        'INVALID_REPLACEMENT_CATEGORY',
      );
    }

    await this.unitOfWork.runInTransaction(async () => {
      const existing = await this.categoryRepository.findByIdAndOwnerForUpdate(
        input.categoryId,
        input.ownerUserId,
      );
      if (!existing) {
        throw new NotFoundError('Categoria não encontrada.', 'CATEGORY_NOT_FOUND');
      }

      if (replacementId) {
        const replacement = await this.categoryRepository.findByIdAndOwner(
          replacementId,
          input.ownerUserId,
        );
        if (!replacement) {
          throw new NotFoundError(
            'Categoria substituta não encontrada.',
            'REPLACEMENT_CATEGORY_NOT_FOUND',
          );
        }
        if (replacement.archivedAt !== null) {
          throw new ValidationError(
            'Escolha uma categoria substituta ativa (não arquivada).',
            'ARCHIVED_REPLACEMENT_CATEGORY',
          );
        }
      }

      const [ledgerTxCount, externalUsageMap] = await Promise.all([
        this.transactionRepository.countAllByOwnerAndCategory(input.ownerUserId, input.categoryId),
        this.sharedGuard.getExternalCategoryUsageCounts(input.ownerUserId, input.categoryId, false),
      ]);
      const inUseCount = ledgerTxCount + (externalUsageMap.get(input.categoryId) ?? 0);

      if (inUseCount > 0 && !replacementId && !uncategorize) {
        throw new ConflictError(
          'Esta categoria está em uso por transações. Escolha reatribuí-las para outra categoria ou mantê-las como "Sem categoria".',
          'CATEGORY_IN_USE',
          { transactionCount: inUseCount },
        );
      }

      const now = this.clock.now();
      if (ledgerTxCount > 0) {
        await this.transactionRepository.reassignCategory(
          input.ownerUserId,
          input.categoryId,
          replacementId ?? null,
          now,
        );
      }

      if (replacementId || uncategorize || inUseCount > 0) {
        await this.installmentPurchaseRepository.reassignCategory(
          input.ownerUserId,
          input.categoryId,
          replacementId ?? null,
          now,
        );

        const event: LedgerCategoryDeletedEvent = {
          name: LEDGER_CATEGORY_DELETED_EVENT,
          occurredAt: now,
          payload: {
            ownerUserId: input.ownerUserId,
            deletedCategoryId: input.categoryId,
            replacementCategoryId: replacementId ?? null,
          },
        };
        await this.eventBus.publish(event);
      }

      await this.categoryRepository.deleteByIdAndOwner(input.categoryId, input.ownerUserId);
    });
  }
}
