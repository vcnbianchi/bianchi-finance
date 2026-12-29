import {
  splitInstallmentCents,
  type InstallmentItemDto,
  type InstallmentPurchaseDetailResponse,
  type InstallmentPurchaseDto,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { CardPort } from '../../../cards/index.js';
import type { CategoryPort } from '../../../categories/index.js';
import type { StatementPort } from '../../../statements/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import { InstallmentPurchase } from '../../domain/entities/installmentPurchase.js';
import type { InstallmentPurchaseRepository } from '../../domain/repositories/installmentPurchaseRepository.js';

const MAX_STATEMENT_REFERENCE_YEAR = 2100;

function toInstallmentPurchaseDto(purchase: InstallmentPurchase): InstallmentPurchaseDto {
  return {
    id: purchase.id,
    creditCardId: purchase.creditCardId,
    categoryId: purchase.categoryId,
    description: purchase.description,
    totalAmountCents: purchase.totalAmountCents,
    totalInstallments: purchase.totalInstallments,
    currencyCode: purchase.currencyCode,
    purchaseDate: purchase.purchaseDate,
    createdAt: purchase.createdAt.toISOString(),
    updatedAt: purchase.updatedAt.toISOString(),
  };
}

export class GetInstallmentPurchaseUseCase {
  constructor(
    private readonly purchaseRepository: InstallmentPurchaseRepository,
    private readonly transactionPort: TransactionPort,
    private readonly statementPort: StatementPort,
  ) {}

  public async execute(
    ownerUserId: string,
    purchaseId: string,
  ): Promise<InstallmentPurchaseDetailResponse> {
    const purchase = await this.purchaseRepository.findByIdAndOwner(purchaseId, ownerUserId);
    if (!purchase) {
      throw new NotFoundError('Compra parcelada não encontrada.', 'INSTALLMENT_PURCHASE_NOT_FOUND');
    }

    const txRows = await this.transactionPort.findByInstallmentPurchase(purchase.id, ownerUserId);
    const statementIds = txRows
      .map((t) => t.statementId)
      .filter((id): id is string => id !== null);
    const statements = await this.statementPort.findByIdsAndOwner(statementIds, ownerUserId);
    const stmtById = new Map(statements.map((s) => [s.id, s]));

    const installments: InstallmentItemDto[] = txRows.map((tx) => {
      const stmt = stmtById.get(tx.statementId!)!;
      return {
        transactionId: tx.id,
        installmentNumber: tx.installmentNumber!,
        totalInstallments: tx.totalInstallments!,
        amountCents: tx.amountCents,
        occurredOn: tx.occurredOn,
        statementId: stmt.id,
        referenceYear: stmt.referenceYear,
        referenceMonth: stmt.referenceMonth,
        closingDate: stmt.closingDate,
        dueDate: stmt.dueDate,
        statementStatus: stmt.status,
      };
    });

    return {
      installmentPurchase: toInstallmentPurchaseDto(purchase),
      installments,
    };
  }
}

export interface CreateInstallmentPurchaseInput {
  ownerUserId: string;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  purchaseDate: string;
  creditCardId: string;
  categoryId: string | null;
}

export class CreateInstallmentPurchaseUseCase {
  constructor(
    private readonly purchaseRepository: InstallmentPurchaseRepository,
    private readonly cardPort: CardPort,
    private readonly statementPort: StatementPort,
    private readonly categoryPort: CategoryPort,
    private readonly transactionPort: TransactionPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(
    input: CreateInstallmentPurchaseInput,
  ): Promise<InstallmentPurchaseDetailResponse> {
    const now = this.clock.now();
    const candidatePurchase = InstallmentPurchase.create({
      ownerUserId: input.ownerUserId,
      creditCardId: input.creditCardId,
      categoryId: input.categoryId,
      description: input.description,
      totalAmountCents: input.totalAmountCents,
      totalInstallments: input.totalInstallments,
      purchaseDate: input.purchaseDate,
      now,
    });

    return this.unitOfWork.runInTransaction(async () => {
      const card = await this.cardPort.assertOwned(
        candidatePurchase.creditCardId,
        input.ownerUserId,
      );
      if (candidatePurchase.categoryId) {
        await this.categoryPort.assertOwned(candidatePurchase.categoryId, input.ownerUserId);
      }

      const schedule = card.billingCycle.resolveInstallmentSchedule(
        candidatePurchase.purchaseDate,
        candidatePurchase.totalInstallments,
      );
      const lastEntry = schedule[schedule.length - 1]!;
      if (lastEntry.statementCycle.referenceYear > MAX_STATEMENT_REFERENCE_YEAR) {
        throw new ValidationError(
          `O parcelamento ultrapassa o ano máximo suportado (${MAX_STATEMENT_REFERENCE_YEAR}).`,
          'INSTALLMENT_YEAR_OUT_OF_RANGE',
        );
      }

      const persistedPurchase = await this.purchaseRepository.create(candidatePurchase);
      const amounts = splitInstallmentCents(
        persistedPurchase.totalAmountCents,
        persistedPurchase.totalInstallments,
      );
      const resolvedStatements = await this.statementPort.ensureForCycles(
        card.id,
        input.ownerUserId,
        schedule.map((entry) => entry.statementCycle),
      );

      const persistedTransactions = await this.transactionPort.createInstallmentTransactions(
        schedule.map((entry, index) => ({
          ownerUserId: input.ownerUserId,
          description: persistedPurchase.description,
          amountCents: amounts[index]!,
          occurredOn: entry.occurredOn,
          creditCardId: card.id,
          statementId: resolvedStatements[index]!.id,
          categoryId: persistedPurchase.categoryId,
          installmentPurchaseId: persistedPurchase.id,
          installmentNumber: entry.installmentNumber,
          totalInstallments: persistedPurchase.totalInstallments,
          now,
        })),
      );

      const statusById = await this.statementPort.reconcileStatuses(
        resolvedStatements.map((s) => s.id),
        input.ownerUserId,
      );

      const installments: InstallmentItemDto[] = persistedTransactions.map((tx, index) => {
        const stmt = resolvedStatements[index]!;
        return {
          transactionId: tx.id,
          installmentNumber: tx.installmentNumber!,
          totalInstallments: tx.totalInstallments!,
          amountCents: tx.amountCents,
          occurredOn: tx.occurredOn,
          statementId: stmt.id,
          referenceYear: stmt.referenceYear,
          referenceMonth: stmt.referenceMonth,
          closingDate: stmt.closingDate,
          dueDate: stmt.dueDate,
          statementStatus: statusById.get(stmt.id) ?? 'open',
        };
      });

      return {
        installmentPurchase: toInstallmentPurchaseDto(persistedPurchase),
        installments,
      };
    });
  }
}

export class DeleteInstallmentPurchaseUseCase {
  constructor(
    private readonly purchaseRepository: InstallmentPurchaseRepository,
    private readonly transactionPort: TransactionPort,
    private readonly statementPort: StatementPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  public async execute(ownerUserId: string, purchaseId: string): Promise<void> {
    await this.unitOfWork.runInTransaction(async () => {
      const existing = await this.purchaseRepository.findByIdAndOwnerForUpdate(
        purchaseId,
        ownerUserId,
      );
      if (!existing) {
        throw new NotFoundError(
          'Compra parcelada não encontrada.',
          'INSTALLMENT_PURCHASE_NOT_FOUND',
        );
      }

      const affectedRows = await this.transactionPort.findByInstallmentPurchase(
        existing.id,
        ownerUserId,
        true,
      );

      if (affectedRows.some((r) => r.cancelledAt !== null)) {
        throw new ConflictError(
          'Esta compra parcelada possui parcelas compartilhadas já aceitas ou canceladas. Cancele as parcelas compartilhadas na tela de Compartilhadas para preservar histórico e acertos.',
          'INSTALLMENT_SHARED_PROTECTED',
        );
      }

      const sharedIds = affectedRows.filter((r) => r.splitRule !== null).map((r) => r.id);
      if (sharedIds.length > 0) {
        const hasAcceptedGuests = await this.transactionPort.hasAcceptedGuestShares(sharedIds);
        if (hasAcceptedGuests) {
          throw new ConflictError(
            'Esta compra parcelada possui parcelas compartilhadas já aceitas ou canceladas. Cancele as parcelas compartilhadas na tela de Compartilhadas para preservar histórico e acertos.',
            'INSTALLMENT_SHARED_PROTECTED',
          );
        }
      }

      const childIds = affectedRows.map((r) => r.id);
      const adjStatementIds =
        childIds.length > 0
          ? await this.transactionPort.findAdjustmentStatementIds(ownerUserId, childIds)
          : [];

      if (childIds.length > 0) {
        await this.transactionPort.deleteByIdsAndOwner(childIds, ownerUserId);
      }

      await this.purchaseRepository.deleteByIdAndOwner(existing.id, ownerUserId);

      const affectedStatementIds = Array.from(
        new Set([
          ...affectedRows
            .map((r) => r.statementId)
            .filter((id): id is string => id !== null),
          ...adjStatementIds,
        ]),
      );

      if (affectedStatementIds.length > 0) {
        await this.statementPort.reconcileStatuses(affectedStatementIds, ownerUserId);
      }
    });
  }
}

export class ReassignInstallmentPurchaseCategoryUseCase {
  constructor(
    private readonly purchaseRepository: InstallmentPurchaseRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(
    ownerUserId: string,
    deletedCategoryId: string,
    replacementCategoryId: string | null,
  ): Promise<void> {
    await this.purchaseRepository.reassignCategory(
      ownerUserId,
      deletedCategoryId,
      replacementCategoryId,
      this.clock.now(),
    );
  }
}

export class CleanupUserInstallmentPurchasesUseCase {
  constructor(private readonly purchaseRepository: InstallmentPurchaseRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.purchaseRepository.deleteAllByOwner(ownerUserId);
  }
}
