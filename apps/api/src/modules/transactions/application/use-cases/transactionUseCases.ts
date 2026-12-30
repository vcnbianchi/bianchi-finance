import {
  DEFAULT_CURRENCY_CODE,
  safeAddCents,
  safeSubtractCents,
  type TransactionDto,
  type TransactionListResponse,
  type TransactionType,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import type { AuditLogPort, StoredAuditChanges } from '../../../audit/index.js';
import type { StatementPort } from '../../../statements/index.js';
import { Transaction } from '../../domain/entities/transaction.js';
import {
  TRANSACTION_CATEGORY_UPDATED_EVENT,
  type TransactionCategoryUpdatedEvent,
} from '../../domain/events/transactionEvents.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import { mergePatchTransactionLinks } from '../../domain/services/transactionLinkPolicy.js';
import type {
  TransactionAdjustmentQueryProvider,
  TransactionDeletionGuardProvider,
} from '../ports/transactionOutgoingPorts.js';
import type { TransactionLinkResolver } from '../services/transactionLinkResolver.js';

function toTransactionDto(tx: Transaction, creditCardId: string | null): TransactionDto {
  return {
    id: tx.id,
    type: tx.type,
    description: tx.description,
    amountCents: tx.amountCents,
    currencyCode: tx.currencyCode,
    occurredOn: tx.occurredOn,
    financialAccountId: tx.financialAccountId,
    destinationFinancialAccountId: tx.destinationFinancialAccountId,
    creditCardId,
    statementId: tx.statementId,
    categoryId: tx.categoryId,
    installmentPurchaseId: tx.installmentPurchaseId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    importedDocumentId: tx.importedDocumentId,
    splitRule: tx.splitRule,
    version: tx.version,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}

export interface ListTransactionsInput {
  ownerUserId: string;
  defaultCurrencyCode?: string;
  startDate?: string;
  endDate?: string;
  type?: TransactionType;
  financialAccountId?: string;
  creditCardId?: string;
  statementId?: string;
  categoryId?: string;
  search?: string;
  page: number;
  pageSize: number;
}

export class ListTransactionsUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly statementPort: StatementPort,
    private readonly adjustmentQuery: TransactionAdjustmentQueryProvider,
  ) {}

  public async execute(filter: ListTransactionsInput): Promise<TransactionListResponse> {
    if (filter.startDate && filter.endDate && filter.startDate > filter.endDate) {
      throw new ValidationError('A data inicial deve ser anterior ou igual à data final.', 'INVALID_DATE_RANGE');
    }

    let statementIds: string[] | undefined;
    if (filter.creditCardId) {
      statementIds = await this.statementPort.findStatementIdsByCardAndOwner(filter.creditCardId, filter.ownerUserId);
      if (statementIds.length === 0) {
        return {
          transactions: [],
          pagination: {
            page: filter.page,
            pageSize: filter.pageSize,
            totalItems: 0,
            totalPages: 1,
          },
          summary: {
            currencyCode: filter.defaultCurrencyCode ?? DEFAULT_CURRENCY_CODE,
            totalIncomeCents: 0,
            totalExpenseCents: 0,
            netBalanceCents: 0,
            totalTransfersCents: 0,
            totalStatementPaymentsCents: 0,
          },
        };
      }
    }

    const { transactions, aggregates } = await this.transactionRepository.findPage({
      ownerUserId: filter.ownerUserId,
      startDate: filter.startDate,
      endDate: filter.endDate,
      type: filter.type,
      financialAccountId: filter.financialAccountId,
      statementIds,
      statementId: filter.statementId,
      categoryId: filter.categoryId,
      search: filter.search,
      page: filter.page,
      pageSize: filter.pageSize,
    });

    const totalPages = aggregates.totalItems === 0 ? 1 : Math.ceil(aggregates.totalItems / filter.pageSize);

    const stmtIds = transactions.map((t) => t.statementId).filter((id): id is string => id !== null);
    const allAdjustmentTxIds = Array.from(
      new Set([...transactions.map((t) => t.id), ...aggregates.matchingExpenseIds]),
    );

    const [cardByStmtId, adjustmentsByTxId] = await Promise.all([
      stmtIds.length > 0
        ? this.statementPort.findCreditCardIdsByStatementIds(stmtIds)
        : Promise.resolve(new Map<string, string>()),
      allAdjustmentTxIds.length > 0
        ? this.adjustmentQuery.getTotalsByTransactionIds(filter.ownerUserId, allAdjustmentTxIds)
        : Promise.resolve(new Map()),
    ]);

    let totalAdjustmentsCents = 0;
    for (const expId of aggregates.matchingExpenseIds) {
      const adj = adjustmentsByTxId.get(expId);
      if (adj) {
        totalAdjustmentsCents = safeAddCents(
          totalAdjustmentsCents,
          safeAddCents(adj.refundedCents, adj.reimbursedCents),
        );
      }
    }

    const totalExpenseCents = Math.max(0, safeSubtractCents(aggregates.grossExpenseCents, totalAdjustmentsCents));
    const summaryCurrencyCode = transactions[0]?.currencyCode ?? filter.defaultCurrencyCode ?? DEFAULT_CURRENCY_CODE;

    return {
      transactions: transactions.map((tx) => {
        const creditCardId = tx.statementId ? (cardByStmtId.get(tx.statementId) ?? null) : null;
        const dto = toTransactionDto(tx, creditCardId);
        const adj = adjustmentsByTxId.get(tx.id);
        const refundedAmountCents = adj?.refundedCents ?? 0;
        const reimbursedAmountCents = adj?.reimbursedCents ?? 0;
        return {
          ...dto,
          refundedAmountCents,
          reimbursedAmountCents,
          netAmountCents: Math.max(
            0,
            safeSubtractCents(dto.amountCents, safeAddCents(refundedAmountCents, reimbursedAmountCents)),
          ),
        };
      }),
      pagination: {
        page: filter.page,
        pageSize: filter.pageSize,
        totalItems: aggregates.totalItems,
        totalPages,
      },
      summary: {
        currencyCode: summaryCurrencyCode,
        totalIncomeCents: aggregates.totalIncomeCents,
        totalExpenseCents,
        netBalanceCents: safeSubtractCents(aggregates.totalIncomeCents, totalExpenseCents),
        totalTransfersCents: aggregates.totalTransfersCents,
        totalStatementPaymentsCents: aggregates.totalStatementPaymentsCents,
      },
    };
  }
}

export class GetTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly statementPort: StatementPort,
    private readonly adjustmentQuery: TransactionAdjustmentQueryProvider,
  ) {}

  public async execute(ownerUserId: string, transactionId: string): Promise<TransactionDto> {
    const tx = await this.transactionRepository.findActiveByIdAndOwner(transactionId, ownerUserId);
    if (!tx) {
      throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
    }

    const cardMap = tx.statementId
      ? await this.statementPort.findCreditCardIdsByStatementIds([tx.statementId])
      : new Map<string, string>();
    const dto = toTransactionDto(tx, tx.statementId ? (cardMap.get(tx.statementId) ?? null) : null);

    if (dto.type === 'expense') {
      const totals = await this.adjustmentQuery.getTotalsByTransactionIds(ownerUserId, [tx.id]);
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
    private readonly statementPort: StatementPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateTransactionInput): Promise<TransactionDto> {
    return this.unitOfWork.runInTransaction(async () => {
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
        currencyCode: resolved.fields.currencyCode,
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
        await this.statementPort.reconcileStatuses([resolved.fields.statementId], input.ownerUserId);
      }

      return toTransactionDto(persisted, resolved.creditCardId);
    });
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
  expectedVersion?: number;
}

export class UpdateTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementPort: StatementPort,
    private readonly adjustmentQuery: TransactionAdjustmentQueryProvider,
    private readonly auditLogPort: AuditLogPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateTransactionInput): Promise<TransactionDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const existingRaw = await this.transactionRepository.findByIdAndOwnerForUpdate(
        input.transactionId,
        input.ownerUserId,
      );
      if (!existingRaw) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      const existingCardMap = existingRaw.statementId
        ? await this.statementPort.findCreditCardIdsByStatementIds([existingRaw.statementId])
        : new Map<string, string>();
      const existingCreditCardId = existingRaw.statementId
        ? (existingCardMap.get(existingRaw.statementId) ?? null)
        : null;
      const existing = existingRaw.withCreditCardId(existingCreditCardId);

      existing.assertExpectedVersion(input.expectedVersion);
      existing.assertCanBeUpdated(input);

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

      const adjTotals = await this.adjustmentQuery.getTotalsByTransactionIds(input.ownerUserId, [existing.id]);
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
        input.expectedVersion,
      );

      if (existing.isShared() && resolved.fields.categoryId !== existing.categoryId) {
        const event: TransactionCategoryUpdatedEvent = {
          name: TRANSACTION_CATEGORY_UPDATED_EVENT,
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
        await this.statementPort.reconcileStatuses(Array.from(affectedStatements), input.ownerUserId);
      }

      return toTransactionDto(saved, resolved.creditCardId);
    });
  }
}

export class DeleteTransactionUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly statementPort: StatementPort,
    private readonly adjustmentQuery: TransactionAdjustmentQueryProvider,
    private readonly deletionGuard: TransactionDeletionGuardProvider,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  public async execute(ownerUserId: string, transactionId: string): Promise<void> {
    await this.unitOfWork.runInTransaction(async () => {
      const existing = await this.transactionRepository.findByIdAndOwnerForUpdate(transactionId, ownerUserId);
      if (!existing) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      existing.assertCanBeDeletedDirectly();

      if (existing.isShared()) {
        const hasAcceptedGuests = await this.deletionGuard.hasAcceptedGuestShares([existing.id]);
        if (hasAcceptedGuests) {
          throw new ConflictError(
            'Transações compartilhadas já aceitas não podem ser excluídas diretamente. Utilize o cancelamento na tela de Compartilhadas para preservar o histórico e acertos.',
            'SHARED_TRANSACTION_ACCEPTED_DELETE_FORBIDDEN',
          );
        }
      }

      const adjStatementIds = await this.adjustmentQuery.findStatementIdsByTransactionIds(ownerUserId, [existing.id]);

      await this.transactionRepository.deleteByIdAndOwner(existing.id, ownerUserId);

      const affectedStatements = new Set<string>(adjStatementIds);
      if (existing.statementId) {
        affectedStatements.add(existing.statementId);
      }

      if (affectedStatements.size > 0) {
        await this.statementPort.reconcileStatuses(Array.from(affectedStatements), ownerUserId);
      }
    });
  }
}

export class ReassignTransactionCategoryUseCase {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(
    ownerUserId: string,
    deletedCategoryId: string,
    replacementCategoryId: string | null,
  ): Promise<void> {
    await this.transactionRepository.reassignCategory(
      ownerUserId,
      deletedCategoryId,
      replacementCategoryId,
      this.clock.now(),
    );
  }
}

export class CleanupUserTransactionsUseCase {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.transactionRepository.deleteAllByOwner(ownerUserId);
  }
}
