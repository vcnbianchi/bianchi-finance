import {
  safeAddCents,
  type DuplicateCandidateTransactionDto,
  type ImportBatchItemType,
  type SplitRule,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import type { StatementPort } from '../../../statements/index.js';
import { Transaction } from '../../domain/entities/transaction.js';
import {
  PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
  type PreservedSharedTransactionsDetachedEvent,
} from '../../domain/events/transactionEvents.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import type {
  TransactionAdjustmentQueryProvider,
  TransactionAdjustmentTotals,
  TransactionDeletionGuardProvider,
} from '../ports/transactionOutgoingPorts.js';
import type {
  CreateInstallmentTransactionItem,
  OwnedMonthlyTransactionInput,
  ReportingTransactionMetadata,
  SharedTransactionPatch,
  TransactionPort,
  TransactionQueryPort,
  TransactionSnapshot,
} from '../ports/transactionPort.js';
import type { TransactionLinkResolver } from './transactionLinkResolver.js';

function getMonthDateBounds(year: number, month: number): { startDate: string; endDate: string } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
  };
}

function toSnapshot(tx: Transaction, creditCardId: string | null): TransactionSnapshot {
  return {
    id: tx.id,
    ownerUserId: tx.ownerUserId,
    type: tx.type,
    description: tx.description,
    amountCents: tx.amountCents,
    currencyCode: tx.currencyCode,
    occurredOn: tx.occurredOn,
    splitRule: tx.splitRule,
    financialAccountId: tx.financialAccountId,
    creditCardId,
    statementId: tx.statementId,
    importedDocumentId: tx.importedDocumentId,
    categoryId: tx.categoryId,
    privateNotes: tx.privateNotes,
    installmentPurchaseId: tx.installmentPurchaseId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    version: tx.version,
    cancelledAt: tx.cancelledAt,
    cancellationReason: tx.cancellationReason,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}

export class TransactionPortService implements TransactionPort, TransactionQueryPort {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly statementPort: StatementPort,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly deletionGuard: TransactionDeletionGuardProvider,
    private readonly adjustmentQuery: TransactionAdjustmentQueryProvider,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  private async enrichMany(txs: readonly Transaction[]): Promise<TransactionSnapshot[]> {
    const stmtIds = txs.map((t) => t.statementId).filter((id): id is string => id !== null);
    const cardByStmtId =
      stmtIds.length > 0
        ? await this.statementPort.findCreditCardIdsByStatementIds(stmtIds)
        : new Map<string, string>();
    return txs.map((tx) => toSnapshot(tx, tx.statementId ? (cardByStmtId.get(tx.statementId) ?? null) : null));
  }

  private async enrichOne(tx: Transaction | null): Promise<TransactionSnapshot | null> {
    if (!tx) return null;
    const [enriched] = await this.enrichMany([tx]);
    return enriched ?? null;
  }

  public async findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<TransactionSnapshot | null> {
    return this.enrichOne(await this.transactionRepository.findActiveByIdAndOwner(id, ownerUserId));
  }

  public async findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<TransactionSnapshot | null> {
    return this.enrichOne(await this.transactionRepository.findByIdAndOwnerForUpdate(id, ownerUserId));
  }

  public async lockByIdForUpdate(id: string): Promise<TransactionSnapshot | null> {
    return this.enrichOne(await this.transactionRepository.findByIdForUpdate(id));
  }

  public async findByIds(ids: readonly string[]): Promise<Map<string, TransactionSnapshot>> {
    const txs = await this.transactionRepository.findByIds(ids);
    const enriched = await this.enrichMany(txs);
    const map = new Map<string, TransactionSnapshot>();
    for (const snap of enriched) {
      map.set(snap.id, snap);
    }
    return map;
  }

  public async findByInstallmentPurchase(
    installmentPurchaseId: string,
    ownerUserId: string,
    forUpdate = false,
  ): Promise<TransactionSnapshot[]> {
    const txs = await this.transactionRepository.findByInstallmentPurchase(
      installmentPurchaseId,
      ownerUserId,
      forUpdate,
    );
    return this.enrichMany(txs);
  }

  public async createInstallmentTransactions(
    items: readonly CreateInstallmentTransactionItem[],
  ): Promise<TransactionSnapshot[]> {
    const entities = items.map((item) =>
      Transaction.create({
        ownerUserId: item.ownerUserId,
        type: 'expense',
        description: item.description,
        amountCents: item.amountCents,
        currencyCode: item.currencyCode,
        occurredOn: item.occurredOn,
        financialAccountId: null,
        destinationFinancialAccountId: null,
        creditCardId: item.creditCardId,
        statementId: item.statementId,
        categoryId: item.categoryId,
        installmentPurchaseId: item.installmentPurchaseId,
        installmentNumber: item.installmentNumber,
        totalInstallments: item.totalInstallments,
        now: item.now,
      }),
    );
    const created = await this.transactionRepository.createMany(entities);
    return created.map((tx, idx) => toSnapshot(tx, items[idx]?.creditCardId ?? null));
  }

  public async deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void> {
    await this.transactionRepository.deleteByIdsAndOwner(ids, ownerUserId);
  }

  public async hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean> {
    return this.deletionGuard.hasAcceptedGuestShares(transactionIds);
  }

  public async getAdjustmentTotals(transactionId: string): Promise<TransactionAdjustmentTotals> {
    return this.adjustmentQuery.getTotalsByTransactionId(transactionId);
  }

  public async findAdjustmentStatementIds(ownerUserId: string, transactionIds: readonly string[]): Promise<string[]> {
    return this.adjustmentQuery.findStatementIdsByTransactionIds(ownerUserId, transactionIds);
  }

  public async markAsShared(transactionId: string, splitRule: SplitRule, now: Date): Promise<void> {
    await this.transactionRepository.updateSharedFields(transactionId, { splitRule }, now);
  }

  public async updateSharedFields(
    transactionId: string,
    patch: SharedTransactionPatch,
    now: Date,
    expectedVersion?: number,
  ): Promise<void> {
    await this.transactionRepository.updateSharedFields(transactionId, patch, now, expectedVersion);
  }

  public async updateOwnerPrivateMetadata(
    transactionId: string,
    patch: { categoryId?: string | null; privateNotes?: string | null },
    now: Date,
  ): Promise<void> {
    await this.transactionRepository.updateOwnerPrivateMetadata(transactionId, patch, now);
  }

  public async cancelSharedTransaction(
    transactionId: string,
    cancelledByUserId: string,
    reason: string | null,
    ownerUserId: string | null,
    statementId: string | null,
    now: Date,
    expectedVersion?: number,
  ): Promise<void> {
    await this.transactionRepository.cancelTransaction(transactionId, cancelledByUserId, reason, now, expectedVersion);

    const adjStmtIds = await this.adjustmentQuery.findStatementIdsByTransactionId(transactionId);
    const statementsToReconcile = new Set<string>(adjStmtIds);
    if (statementId) {
      statementsToReconcile.add(statementId);
    }
    if (ownerUserId && statementsToReconcile.size > 0) {
      await this.statementPort.reconcileStatuses(Array.from(statementsToReconcile), ownerUserId);
    }
  }

  public async bumpVersion(transactionId: string, now: Date): Promise<void> {
    await this.transactionRepository.bumpVersion(transactionId, now);
  }

  public async detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    now: Date,
  ): Promise<void> {
    if (transactionIds.length === 0) return;

    // Notify expense-adjustments to delete Owner's private adjustments on preserved shared txns
    const event: PreservedSharedTransactionsDetachedEvent = {
      name: PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
      occurredAt: now,
      payload: {
        ownerUserId,
        transactionIds,
      },
    };
    await this.eventBus.publish(event);

    await this.transactionRepository.detachPreservedSharedTransactionsForDeletedOwner(ownerUserId, transactionIds, now);
  }

  public async deleteOwnerlessByIds(transactionIds: readonly string[]): Promise<void> {
    await this.transactionRepository.deleteOwnerlessByIds(transactionIds);
  }

  public async findDuplicateCandidates(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<DuplicateCandidateTransactionDto[]> {
    const rows = await this.transactionRepository.findDuplicateCandidateRows(ownerUserId, params);
    const enriched = await this.enrichMany(rows);
    return enriched.map((tx) => ({
      id: tx.id,
      type: tx.type as ImportBatchItemType,
      description: tx.description,
      amountCents: tx.amountCents,
      currencyCode: tx.currencyCode,
      occurredOn: tx.occurredOn,
      financialAccountId: tx.financialAccountId,
      creditCardId: tx.creditCardId,
    }));
  }

  public async findByImportNaturalKeys(
    ownerUserId: string,
    naturalKeys: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>> {
    const rows = await this.transactionRepository.findActiveByImportNaturalKeys(ownerUserId, naturalKeys);
    if (rows.length === 0) return new Map();

    const stmtIds = rows.map((t) => t.statementId).filter((id): id is string => id !== null);
    const cardByStmtId =
      stmtIds.length > 0
        ? await this.statementPort.findCreditCardIdsByStatementIds(stmtIds)
        : new Map<string, string>();

    const map = new Map<string, DuplicateCandidateTransactionDto>();
    for (const tx of rows) {
      if (!tx.importNaturalKey || (tx.type !== 'income' && tx.type !== 'expense')) continue;
      map.set(tx.importNaturalKey, {
        id: tx.id,
        type: tx.type,
        description: tx.description,
        amountCents: tx.amountCents,
        currencyCode: tx.currencyCode,
        occurredOn: tx.occurredOn,
        financialAccountId: tx.financialAccountId,
        creditCardId: tx.statementId ? (cardByStmtId.get(tx.statementId) ?? null) : null,
      });
    }
    return map;
  }

  public async getSummariesByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>> {
    const rows = await this.transactionRepository.findActiveSummariesByIds(ownerUserId, transactionIds);
    const enriched = await this.enrichMany(rows);
    const map = new Map<string, DuplicateCandidateTransactionDto>();
    for (const tx of enriched) {
      map.set(tx.id, {
        id: tx.id,
        type: tx.type as ImportBatchItemType,
        description: tx.description,
        amountCents: tx.amountCents,
        currencyCode: tx.currencyCode,
        occurredOn: tx.occurredOn,
        financialAccountId: tx.financialAccountId,
        creditCardId: tx.creditCardId,
      });
    }
    return map;
  }

  public async assertOwnedForLinking(ownerUserId: string, transactionId: string): Promise<void> {
    const existing = await this.transactionRepository.findActiveByIdAndOwner(transactionId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Transação para vínculo não encontrada.', 'LINK_TRANSACTION_NOT_FOUND');
    }
  }

  public async createImportedTransaction(
    ownerUserId: string,
    input: {
      type: ImportBatchItemType;
      description: string;
      amountCents: number;
      occurredOn: string;
      financialAccountId: string | null;
      creditCardId: string | null;
      categoryId: string | null;
      importedDocumentId: string;
      importNaturalKey?: string | null;
    },
  ): Promise<{ id: string; statementId: string | null }> {
    const resolved = await this.linkResolver.resolveAndValidate(ownerUserId, {
      type: input.type,
      description: input.description,
      amountCents: input.amountCents,
      occurredOn: input.occurredOn,
      financialAccountId: input.financialAccountId,
      destinationFinancialAccountId: null,
      creditCardId: input.creditCardId,
      statementId: null,
      categoryId: input.categoryId,
    });

    const entity = Transaction.create({
      ownerUserId,
      type: resolved.fields.type,
      description: resolved.fields.description,
      amountCents: resolved.fields.amountCents,
      currencyCode: resolved.fields.currencyCode,
      occurredOn: resolved.fields.occurredOn,
      financialAccountId: resolved.fields.financialAccountId,
      destinationFinancialAccountId: null,
      creditCardId: resolved.creditCardId,
      statementId: resolved.fields.statementId,
      categoryId: resolved.fields.categoryId,
      importedDocumentId: input.importedDocumentId,
      importNaturalKey: input.importNaturalKey ?? null,
      now: this.clock.now(),
    });

    const persisted = await this.transactionRepository.create(entity);
    return { id: persisted.id, statementId: persisted.statementId };
  }

  public async linkDocumentToTransaction(
    ownerUserId: string,
    transactionId: string,
    importedDocumentId: string,
    importNaturalKey?: string | null,
  ): Promise<{ previousImportedDocumentId: string | null }> {
    const existing = await this.transactionRepository.findByIdAndOwnerForUpdate(transactionId, ownerUserId);
    if (!existing || existing.isCancelled()) {
      throw new NotFoundError('Transação para vínculo não encontrada.', 'LINK_TRANSACTION_NOT_FOUND');
    }

    await this.transactionRepository.setImportedDocumentId(
      transactionId,
      ownerUserId,
      importedDocumentId,
      this.clock.now(),
      importNaturalKey,
    );

    return { previousImportedDocumentId: existing.importedDocumentId };
  }

  public async listOwnedMonthlyTransactions(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<OwnedMonthlyTransactionInput[]> {
    const { startDate, endDate } = getMonthDateBounds(referenceYear, referenceMonth);
    const txs = await this.transactionRepository.findActiveIncomeExpenseByOwnerAndDateRange(
      ownerUserId,
      startDate,
      endDate,
    );
    if (txs.length === 0) return [];

    const adjMap = await this.adjustmentQuery.getTotalsByTransactionIds(
      ownerUserId,
      txs.map((t) => t.id),
    );

    return txs.map((tx) => {
      const adj = adjMap.get(tx.id);
      const totalAdjustmentsCents = safeAddCents(adj?.refundedCents ?? 0, adj?.reimbursedCents ?? 0);
      return {
        id: tx.id,
        type: tx.type as 'income' | 'expense',
        categoryId: tx.categoryId,
        amountCents: tx.amountCents,
        currencyCode: tx.currencyCode,
        totalAdjustmentsCents,
        isShared: tx.isShared(),
      };
    });
  }

  public async findMetadataByIds(
    transactionIds: readonly string[],
  ): Promise<Map<string, ReportingTransactionMetadata>> {
    if (transactionIds.length === 0) return new Map();
    const txs = await this.transactionRepository.findByIds(transactionIds);
    const map = new Map<string, ReportingTransactionMetadata>();
    for (const tx of txs) {
      if (tx.type !== 'income' && tx.type !== 'expense') continue;
      map.set(tx.id, {
        id: tx.id,
        occurredOn: tx.occurredOn,
        type: tx.type,
        currencyCode: tx.currencyCode,
        isShared: tx.isShared(),
        cancelledAt: tx.cancelledAt,
      });
    }
    return map;
  }
}
