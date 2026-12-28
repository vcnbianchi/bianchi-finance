import type { SplitRule, TransactionType } from '@bianchi-finance/shared';

export interface LedgerSharedTransactionSnapshot {
  id: string;
  ownerUserId: string | null;
  type: TransactionType;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  splitRule: SplitRule | null;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  importedDocumentId: string | null;
  categoryId: string | null;
  privateNotes: string | null;
  installmentPurchaseId: string | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LedgerSharedTransactionPatch {
  description?: string;
  amountCents?: number;
  splitRule?: SplitRule;
  categoryId?: string | null;
  privateNotes?: string | null;
}

/**
 * Public cross-module port exposed by Ledger so Sharing can lock, inspect, and update
 * transaction fields, validate owned accounts/categories, reconcile statements, and detach
 * preserved shared transactions on owner account deletion without importing Ledger internals.
 */
export interface LedgerSharingPort {
  assertAccountOwned(accountId: string, ownerUserId: string): Promise<void>;
  assertCategoryOwned(categoryId: string, ownerUserId: string): Promise<void>;
  findOwnedTransactionForUpdate(
    transactionId: string,
    ownerUserId: string,
  ): Promise<LedgerSharedTransactionSnapshot | null>;
  lockTransactionForUpdate(transactionId: string): Promise<LedgerSharedTransactionSnapshot | null>;
  findTransactionsByIds(
    transactionIds: readonly string[],
  ): Promise<Map<string, LedgerSharedTransactionSnapshot>>;
  getAdjustmentTotals(
    transactionId: string,
  ): Promise<{ refundedCents: number; reimbursedCents: number }>;
  markTransactionAsShared(transactionId: string, splitRule: SplitRule, now: Date): Promise<void>;
  updateSharedTransaction(
    transactionId: string,
    patch: LedgerSharedTransactionPatch,
    now: Date,
  ): Promise<void>;
  reconcileStatementIfPresent(statementId: string | null, ownerUserId: string | null): Promise<void>;
  cancelSharedTransaction(
    transactionId: string,
    cancelledByUserId: string,
    reason: string | null,
    ownerUserId: string | null,
    statementId: string | null,
    now: Date,
  ): Promise<void>;
  detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    now: Date,
  ): Promise<void>;
  deleteOwnerlessTransactionsByIds(transactionIds: readonly string[]): Promise<void>;
}
