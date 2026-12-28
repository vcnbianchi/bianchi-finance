import type { SplitRule } from '@bianchi-finance/shared';
import type { Transaction } from '../../domain/entities/transaction.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import type {
  LedgerSharedTransactionPatch,
  LedgerSharedTransactionSnapshot,
  LedgerSharingPort,
} from '../ports/ledgerSharingPort.js';
import type {
  LedgerStatementReconciler,
  TransactionLinkResolver,
} from './ledgerBalanceService.js';

function toSnapshot(tx: Transaction): LedgerSharedTransactionSnapshot {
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
    creditCardId: tx.creditCardId,
    statementId: tx.statementId,
    importedDocumentId: tx.importedDocumentId,
    categoryId: tx.categoryId,
    privateNotes: tx.privateNotes,
    installmentPurchaseId: tx.installmentPurchaseId,
    cancelledAt: tx.cancelledAt,
    cancellationReason: tx.cancellationReason,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}

export class LedgerSharingService implements LedgerSharingPort {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementReconciler: LedgerStatementReconciler,
  ) {}

  public async assertAccountOwned(accountId: string, ownerUserId: string): Promise<void> {
    await this.linkResolver.assertAccountOwned(accountId, ownerUserId);
  }

  public async assertCategoryOwned(categoryId: string, ownerUserId: string): Promise<void> {
    await this.linkResolver.assertCategoryOwned(categoryId, ownerUserId);
  }

  public async findOwnedTransactionForUpdate(
    transactionId: string,
    ownerUserId: string,
  ): Promise<LedgerSharedTransactionSnapshot | null> {
    const tx = await this.transactionRepository.findByIdAndOwnerForUpdate(
      transactionId,
      ownerUserId,
    );
    return tx ? toSnapshot(tx) : null;
  }

  public async lockTransactionForUpdate(
    transactionId: string,
  ): Promise<LedgerSharedTransactionSnapshot | null> {
    const tx = await this.transactionRepository.findByIdForUpdate(transactionId);
    return tx ? toSnapshot(tx) : null;
  }

  public async findTransactionsByIds(
    transactionIds: readonly string[],
  ): Promise<Map<string, LedgerSharedTransactionSnapshot>> {
    const txs = await this.transactionRepository.findByIds(transactionIds);
    const map = new Map<string, LedgerSharedTransactionSnapshot>();
    for (const tx of txs) {
      map.set(tx.id, toSnapshot(tx));
    }
    return map;
  }

  public async getAdjustmentTotals(
    transactionId: string,
  ): Promise<{ refundedCents: number; reimbursedCents: number }> {
    return this.adjustmentRepository.getTotalsByTransactionId(transactionId);
  }

  public async markTransactionAsShared(
    transactionId: string,
    splitRule: SplitRule,
    now: Date,
  ): Promise<void> {
    await this.transactionRepository.updateSharedFields(transactionId, { splitRule }, now);
  }

  public async updateSharedTransaction(
    transactionId: string,
    patch: LedgerSharedTransactionPatch,
    now: Date,
  ): Promise<void> {
    await this.transactionRepository.updateSharedFields(transactionId, patch, now);
  }

  public async reconcileStatementIfPresent(
    statementId: string | null,
    ownerUserId: string | null,
  ): Promise<void> {
    if (statementId && ownerUserId) {
      await this.statementReconciler.reconcileStatuses([statementId], ownerUserId);
    }
  }

  public async cancelSharedTransaction(
    transactionId: string,
    cancelledByUserId: string,
    reason: string | null,
    ownerUserId: string | null,
    statementId: string | null,
    now: Date,
  ): Promise<void> {
    await this.transactionRepository.cancelTransaction(
      transactionId,
      cancelledByUserId,
      reason,
      now,
    );

    const adjStatementIds =
      await this.adjustmentRepository.findStatementIdsByTransactionId(transactionId);
    const statementsToReconcile = new Set<string>(adjStatementIds);
    if (statementId) {
      statementsToReconcile.add(statementId);
    }
    if (ownerUserId && statementsToReconcile.size > 0) {
      await this.statementReconciler.reconcileStatuses(
        Array.from(statementsToReconcile),
        ownerUserId,
      );
    }
  }

  public async detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    now: Date,
  ): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.adjustmentRepository.deleteByOwnerAndTransactionIds(ownerUserId, transactionIds);
    await this.transactionRepository.detachPreservedSharedTransactionsForDeletedOwner(
      ownerUserId,
      transactionIds,
      now,
    );
  }

  public async deleteOwnerlessTransactionsByIds(transactionIds: readonly string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.transactionRepository.deleteOwnerlessByIds(transactionIds);
  }
}
