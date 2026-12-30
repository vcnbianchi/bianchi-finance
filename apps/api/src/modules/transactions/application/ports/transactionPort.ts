import type {
  DuplicateCandidateTransactionDto,
  ImportBatchItemType,
  SplitRule,
  TransactionType,
} from '@bianchi-finance/shared';
import type { TransactionAdjustmentTotals } from './transactionOutgoingPorts.js';

export interface TransactionSnapshot {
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
  installmentNumber: number | null;
  totalInstallments: number | null;
  version: number;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SharedTransactionPatch {
  description?: string;
  amountCents?: number;
  splitRule?: SplitRule;
  categoryId?: string | null;
  privateNotes?: string | null;
}

export interface OwnedMonthlyTransactionInput {
  id: string;
  type: 'income' | 'expense';
  categoryId: string | null;
  amountCents: number;
  currencyCode: string;
  totalAdjustmentsCents: number;
  isShared: boolean;
}

export interface ReportingTransactionMetadata {
  id: string;
  occurredOn: string;
  type: 'income' | 'expense';
  currencyCode: string;
  isShared: boolean;
  cancelledAt: Date | null;
}

export interface CreateInstallmentTransactionItem {
  ownerUserId: string;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  creditCardId: string;
  statementId: string;
  categoryId: string | null;
  installmentPurchaseId: string;
  installmentNumber: number;
  totalInstallments: number;
  now: Date;
}

/**
 * Public domain port exposed by Transactions for higher-level domain modules
 * (`installment-purchases`, `expense-adjustments`, `import-batches`, `transaction-shares`, `settlements`).
 */
export interface TransactionPort {
  findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<TransactionSnapshot | null>;
  findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<TransactionSnapshot | null>;
  lockByIdForUpdate(id: string): Promise<TransactionSnapshot | null>;
  findByIds(ids: readonly string[]): Promise<Map<string, TransactionSnapshot>>;
  findByInstallmentPurchase(
    installmentPurchaseId: string,
    ownerUserId: string,
    forUpdate?: boolean,
  ): Promise<TransactionSnapshot[]>;
  createInstallmentTransactions(items: readonly CreateInstallmentTransactionItem[]): Promise<TransactionSnapshot[]>;
  deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void>;
  hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean>;
  getAdjustmentTotals(transactionId: string): Promise<TransactionAdjustmentTotals>;
  findAdjustmentStatementIds(ownerUserId: string, transactionIds: readonly string[]): Promise<string[]>;
  markAsShared(transactionId: string, splitRule: SplitRule, now: Date): Promise<void>;
  updateSharedFields(
    transactionId: string,
    patch: SharedTransactionPatch,
    now: Date,
    expectedVersion?: number,
  ): Promise<void>;
  updateOwnerPrivateMetadata(
    transactionId: string,
    patch: { categoryId?: string | null; privateNotes?: string | null },
    now: Date,
  ): Promise<void>;
  cancelSharedTransaction(
    transactionId: string,
    cancelledByUserId: string,
    reason: string | null,
    ownerUserId: string | null,
    statementId: string | null,
    now: Date,
    expectedVersion?: number,
  ): Promise<void>;
  bumpVersion(transactionId: string, now: Date): Promise<void>;
  detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    now: Date,
  ): Promise<void>;
  deleteOwnerlessByIds(transactionIds: readonly string[]): Promise<void>;
  // Import support
  findDuplicateCandidates(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<DuplicateCandidateTransactionDto[]>;
  findByImportNaturalKeys(
    ownerUserId: string,
    naturalKeys: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>>;
  getSummariesByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>>;
  assertOwnedForLinking(ownerUserId: string, transactionId: string): Promise<void>;
  createImportedTransaction(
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
  ): Promise<{ id: string; statementId: string | null }>;
  linkDocumentToTransaction(
    ownerUserId: string,
    transactionId: string,
    importedDocumentId: string,
    importNaturalKey?: string | null,
  ): Promise<{ previousImportedDocumentId: string | null }>;
}

/**
 * Public read-only query port exposed by Transactions for BFF Dashboard.
 */
export interface TransactionQueryPort {
  listOwnedMonthlyTransactions(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<OwnedMonthlyTransactionInput[]>;
  findMetadataByIds(transactionIds: readonly string[]): Promise<Map<string, ReportingTransactionMetadata>>;
}
