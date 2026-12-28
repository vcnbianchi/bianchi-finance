import type {
  TransactionDto,
  TransactionListResponse,
  TransactionType,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import type { AuditLogPort, StoredAuditChanges } from '../../../audit/index.js';
import { Transaction } from '../../domain/entities/transaction.js';
import {
  LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT,
  type LedgerTransactionCategoryUpdatedEvent,
} from '../../domain/events/ledgerEvents.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';
import type {
  TransactionListFilter,
  TransactionRepository,
} from '../../domain/repositories/transactionRepository.js';
import { mergePatchTransactionLinks } from '../../domain/services/transactionLinkPolicy.js';
import type { SharedTransactionGuardPort } from '../ports/sharedTransactionGuardPort.js';
import type {
  LedgerStatementReconciler,
  TransactionLinkResolver,
} from '../services/ledgerBalanceService.js';

function toTransactionDto(tx: Transaction): TransactionDto {
  return {
    id: tx.id,
    type: tx.type,
    description: tx.description,
    amountCents: tx.amountCents,
    currencyCode: tx.currencyCode,
    occurredOn: tx.occurredOn,
    financialAccountId: tx.financialAccountId,
    destinationFinancialAccountId: tx.destinationFinancialAccountId,
    creditCardId: tx.creditCardId,
    statementId: tx.statementId,
    categoryId: tx.categoryId,
    installmentPurchaseId: tx.installmentPurchaseId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    importedDocumentId: tx.importedDocumentId,
    splitRule: tx.splitRule,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}

export class ListTransactionsUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
  ) {}

  public async execute(filter: TransactionListFilter): Promise<TransactionListResponse> {
    if (filter.startDate && filter.endDate && filter.startDate > filter.endDate) {
      throw new ValidationError(
        'A data inicial deve ser anterior ou igual à data final.',
        'INVALID_DATE_RANGE',
      );
    }

    const { transactions, aggregates } = await this.transactionRepository.findPage(filter);
    const totalPages =
      aggregates.totalItems === 0 ? 1 : Math.ceil(aggregates.totalItems / filter.pageSize);

    const pageTxIds = transactions.map((t) => t.id);
    const adjustmentsByTxId =
      pageTxIds.length > 0
        ? await this.adjustmentRepository.getTotalsByTransactionIds(filter.ownerUserId, pageTxIds)
        : new Map();

    const totalExpenseCents = Math.max(
      0,
      aggregates.grossExpenseCents - aggregates.totalAdjustmentsCents,
    );

    return {
      transactions: transactions.map((tx) => {
        const dto = toTransactionDto(tx);
        const adj = adjustmentsByTxId.get(tx.id);
        const refundedAmountCents = adj?.refundedCents ?? 0;
        const reimbursedAmountCents = adj?.reimbursedCents ?? 0;
        return {
          ...dto,
          refundedAmountCents,
          reimbursedAmountCents,
          netAmountCents: Math.max(0, dto.amountCents - refundedAmountCents - reimbursedAmountCents),
        };
      }),
      pagination: {
        page: filter.page,
        pageSize: filter.pageSize,
        totalItems: aggregates.totalItems,
        totalPages,
      },
      summary: {
        totalIncomeCents: aggregates.totalIncomeCents,
        totalExpenseCents,
        netBalanceCents: aggregates.totalIncomeCents - totalExpenseCents,
        totalTransfersCents: aggregates.totalTransfersCents,
        totalStatementPaymentsCents: aggregates.totalStatementPaymentsCents,
      },
    };
  }
}

export class GetTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
  ) {}

  public async execute(ownerUserId: string, transactionId: string): Promise<TransactionDto> {
    const tx = await this.transactionRepository.findActiveByIdAndOwner(transactionId, ownerUserId);
    if (!tx) {
      throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
    }

    const dto = toTransactionDto(tx);
    if (dto.type === 'expense') {
      const totals = await this.adjustmentRepository.getTotalsByTransactionIds(ownerUserId, [
        tx.id,
      ]);
      const adj = totals.get(tx.id);
      const refundedAmountCents = adj?.refundedCents ?? 0;
      const reimbursedAmountCents = adj?.reimbursedCents ?? 0;
      return {
        ...dto,
        refundedAmountCents,
        reimbursedAmountCents,
        netAmountCents: Math.max(0, dto.amountCents - refundedAmountCents - reimbursedAmountCents),
      };
    }

    return dto;
  }
}

export interface CreateTransactionInput {
  ownerUserId: string;
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export class CreateTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementReconciler: LedgerStatementReconciler,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateTransactionInput): Promise<TransactionDto> {
    const created = await this.unitOfWork.runInTransaction(async () => {
      const resolved = await this.linkResolver.resolveAndValidate(input.ownerUserId, {
        type: input.type,
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: input.destinationFinancialAccountId,
        creditCardId: input.creditCardId,
        statementId: input.statementId,
        categoryId: input.categoryId,
      });

      const entity = Transaction.create({
        ownerUserId: input.ownerUserId,
        type: resolved.fields.type,
        description: resolved.fields.description,
        amountCents: resolved.fields.amountCents,
        occurredOn: resolved.fields.occurredOn,
        financialAccountId: resolved.fields.financialAccountId,
        destinationFinancialAccountId: resolved.fields.destinationFinancialAccountId,
        creditCardId: resolved.creditCardId,
        statementId: resolved.fields.statementId,
        categoryId: resolved.fields.categoryId,
        now: this.clock.now(),
      });

      const persisted = await this.transactionRepository.create(entity);

      if (resolved.fields.statementId) {
        await this.statementReconciler.reconcileStatuses(
          [resolved.fields.statementId],
          input.ownerUserId,
        );
      }

      return persisted;
    });

    return toTransactionDto(created);
  }
}

export interface UpdateTransactionInput {
  ownerUserId: string;
  transactionId: string;
  type?: TransactionType;
  description?: string;
  amountCents?: number;
  occurredOn?: string;
  financialAccountId?: string | null;
  destinationFinancialAccountId?: string | null;
  creditCardId?: string | null;
  statementId?: string | null;
  categoryId?: string | null;
}

export class UpdateTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementReconciler: LedgerStatementReconciler,
    private readonly auditLogPort: AuditLogPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateTransactionInput): Promise<TransactionDto> {
    const updated = await this.unitOfWork.runInTransaction(async () => {
      const existing = await this.transactionRepository.findByIdAndOwnerForUpdate(
        input.transactionId,
        input.ownerUserId,
      );
      if (!existing) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      if (existing.isCancelled()) {
        throw new ConflictError(
          'Esta transação compartilhada foi cancelada e não pode ser editada.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      if (existing.isInstallment()) {
        const forbiddenStructuralEdit =
          (input.type !== undefined && input.type !== existing.type) ||
          (input.amountCents !== undefined && input.amountCents !== existing.amountCents) ||
          (input.occurredOn !== undefined && input.occurredOn !== existing.occurredOn) ||
          (input.financialAccountId !== undefined && input.financialAccountId !== null) ||
          (input.destinationFinancialAccountId !== undefined &&
            input.destinationFinancialAccountId !== null) ||
          (input.creditCardId !== undefined && input.creditCardId !== existing.creditCardId) ||
          (input.statementId !== undefined && input.statementId !== existing.statementId);

        if (forbiddenStructuralEdit) {
          throw new ValidationError(
            'Para preservar a soma exata das parcelas, apenas descrição e categoria podem ser alteradas em uma parcela. Para mudar valor, data ou cartão, exclua e cadastre novamente a compra parcelada.',
            'INSTALLMENT_STRUCTURAL_EDIT_FORBIDDEN',
          );
        }
      }

      if (existing.isShared()) {
        const forbiddenSharedEdit =
          (input.type !== undefined && input.type !== existing.type) ||
          (input.amountCents !== undefined && input.amountCents !== existing.amountCents);

        if (forbiddenSharedEdit) {
          throw new ConflictError(
            'Esta transação está compartilhada. Para preservar a soma exata das cotas, não altere tipo ou valor total por aqui; utilize a tela de Transações Compartilhadas.',
            'SHARED_TRANSACTION_AMOUNT_OR_TYPE_LOCKED',
          );
        }
      }

      const nextType = input.type ?? existing.type;
      const mergedLinks = mergePatchTransactionLinks(
        {
          type: existing.type,
          occurredOn: existing.occurredOn,
          financialAccountId: existing.financialAccountId,
          destinationFinancialAccountId: existing.destinationFinancialAccountId,
          creditCardId: existing.creditCardId,
          statementId: existing.statementId,
          categoryId: existing.categoryId,
        },
        input,
      );

      const resolved = await this.linkResolver.resolveAndValidate(input.ownerUserId, {
        type: nextType,
        description: input.description ?? existing.description,
        amountCents: input.amountCents ?? existing.amountCents,
        occurredOn: input.occurredOn ?? existing.occurredOn,
        ...mergedLinks,
      });

      const adjTotals = await this.adjustmentRepository.getTotalsByTransactionIds(
        input.ownerUserId,
        [existing.id],
      );
      const adj = adjTotals.get(existing.id);
      const totalAdjustedCents = (adj?.refundedCents ?? 0) + (adj?.reimbursedCents ?? 0);

      if (totalAdjustedCents > 0) {
        if (nextType !== 'expense') {
          throw new ConflictError(
            'Não é possível alterar o tipo de uma despesa que já possui estornos ou reembolsos vinculados.',
            'TRANSACTION_HAS_ADJUSTMENTS',
          );
        }
        if (resolved.fields.amountCents < totalAdjustedCents) {
          throw new ConflictError(
            'O valor da despesa não pode ser reduzido abaixo do total já estornado ou reembolsado.',
            'AMOUNT_BELOW_ADJUSTMENTS',
          );
        }
      }

      const now = this.clock.now();
      const saved = await this.transactionRepository.updateFields(
        existing.id,
        input.ownerUserId,
        {
          ...resolved.fields,
          updatedAt: now,
        },
        resolved.creditCardId,
      );

      if (existing.isShared() && resolved.fields.categoryId !== existing.categoryId) {
        const event: LedgerTransactionCategoryUpdatedEvent = {
          name: LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT,
          occurredAt: now,
          payload: {
            ownerUserId: input.ownerUserId,
            transactionId: existing.id,
            categoryId: resolved.fields.categoryId,
          },
        };
        await this.eventBus.publish(event);
      }

      if (existing.isShared() || existing.importedDocumentId !== null) {
        const auditChanges: StoredAuditChanges = {};
        if (resolved.fields.description !== existing.description) {
          auditChanges.description = {
            before: existing.description,
            after: resolved.fields.description,
          };
        }
        if (resolved.fields.occurredOn !== existing.occurredOn) {
          auditChanges.occurredOn = {
            before: existing.occurredOn,
            after: resolved.fields.occurredOn,
          };
        }
        if (resolved.fields.amountCents !== existing.amountCents) {
          auditChanges.totalAmountCents = {
            before: existing.amountCents,
            after: resolved.fields.amountCents,
          };
        }
        const ownerPrivateChanges: NonNullable<StoredAuditChanges['ownerPrivate']> = {};
        if (resolved.fields.categoryId !== existing.categoryId) {
          ownerPrivateChanges.categoryId = {
            before: existing.categoryId,
            after: resolved.fields.categoryId,
          };
        }
        if (resolved.fields.financialAccountId !== existing.financialAccountId) {
          ownerPrivateChanges.financialAccountId = {
            before: existing.financialAccountId,
            after: resolved.fields.financialAccountId,
          };
        }
        if (resolved.fields.statementId !== existing.statementId) {
          ownerPrivateChanges.statementId = {
            before: existing.statementId,
            after: resolved.fields.statementId,
          };
        }
        if (Object.keys(ownerPrivateChanges).length > 0) {
          auditChanges.ownerPrivate = ownerPrivateChanges;
        }
        if (Object.keys(auditChanges).length > 0) {
          await this.auditLogPort.record({
            entityType: 'transaction',
            entityId: existing.id,
            transactionId: existing.id,
            actorUserId: input.ownerUserId,
            action: existing.isShared() ? 'shared_updated' : 'imported_transaction_updated',
            changes: auditChanges,
          });
        }
      }

      const affectedStatements = new Set<string>();
      if (existing.statementId) affectedStatements.add(existing.statementId);
      if (resolved.fields.statementId) affectedStatements.add(resolved.fields.statementId);

      if (affectedStatements.size > 0) {
        await this.statementReconciler.reconcileStatuses(
          Array.from(affectedStatements),
          input.ownerUserId,
        );
      }

      return saved;
    });

    return toTransactionDto(updated);
  }
}

export class DeleteTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly statementReconciler: LedgerStatementReconciler,
    private readonly sharedGuard: SharedTransactionGuardPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  public async execute(ownerUserId: string, transactionId: string): Promise<void> {
    await this.unitOfWork.runInTransaction(async () => {
      const existing = await this.transactionRepository.findByIdAndOwnerForUpdate(
        transactionId,
        ownerUserId,
      );
      if (!existing) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      if (existing.isInstallment()) {
        throw new ValidationError(
          'Não é possível excluir uma parcela isoladamente. Abra os detalhes da compra parcelada para excluí-la por completo.',
          'INSTALLMENT_DELETE_FORBIDDEN',
        );
      }

      if (existing.isShared()) {
        if (existing.isCancelled()) {
          throw new ConflictError(
            'Esta transação compartilhada já foi cancelada e permanece registrada para preservação do histórico e acertos.',
            'SHARED_TRANSACTION_ALREADY_CANCELLED',
          );
        }

        const hasAcceptedGuests = await this.sharedGuard.hasAcceptedGuestShares([existing.id]);
        if (hasAcceptedGuests) {
          throw new ConflictError(
            'Transações compartilhadas já aceitas não podem ser excluídas diretamente. Utilize o cancelamento na tela de Compartilhadas para preservar o histórico e acertos.',
            'SHARED_TRANSACTION_ACCEPTED_DELETE_FORBIDDEN',
          );
        }
      }

      const adjStatementIds = await this.adjustmentRepository.findStatementIdsByTransactionIds(
        ownerUserId,
        [existing.id],
      );

      await this.transactionRepository.deleteByIdAndOwner(existing.id, ownerUserId);

      const affectedStatements = new Set<string>(adjStatementIds);
      if (existing.statementId) {
        affectedStatements.add(existing.statementId);
      }

      if (affectedStatements.size > 0) {
        await this.statementReconciler.reconcileStatuses(
          Array.from(affectedStatements),
          ownerUserId,
        );
      }
    });
  }
}
