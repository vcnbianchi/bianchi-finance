import type {
  DuplicateCandidateTransactionDto,
  SplitRule,
  TransactionType,
} from '@bianchi-finance/shared';
import type { Transaction } from '../entities/transaction.js';

export interface TransactionListFilter {
  ownerUserId: string;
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

export interface TransactionListAggregates {
  totalItems: number;
  totalIncomeCents: number;
  grossExpenseCents: number;
  totalAdjustmentsCents: number;
  totalTransfersCents: number;
  totalStatementPaymentsCents: number;
}

export interface TransactionListPageResult {
  transactions: Transaction[];
  aggregates: TransactionListAggregates;
}

export interface TransactionUpdateFields {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  statementId: string | null;
  categoryId: string | null;
  updatedAt: Date;
}

export interface SharedTransactionPatchFields {
  description?: string;
  amountCents?: number;
  splitRule?: SplitRule;
  categoryId?: string | null;
  privateNotes?: string | null;
}

export interface TransactionRepository {
  findPage(filter: TransactionListFilter): Promise<TransactionListPageResult>;
  findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<Transaction | null>;
  findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<Transaction | null>;
  findByIdForUpdate(id: string): Promise<Transaction | null>;
  findByIds(ids: readonly string[]): Promise<Transaction[]>;
  findActiveIncomeExpenseByOwnerAndDateRange(
    ownerUserId: string,
    startDate: string,
    endDate: string,
  ): Promise<Transaction[]>;
  findByInstallmentPurchase(
    installmentPurchaseId: string,
    ownerUserId: string,
    forUpdate?: boolean,
  ): Promise<Transaction[]>;
  create(transaction: Transaction): Promise<Transaction>;
  createMany(transactions: readonly Transaction[]): Promise<Transaction[]>;
  updateFields(
    id: string,
    ownerUserId: string,
    fields: TransactionUpdateFields,
    resolvedCreditCardId: string | null,
  ): Promise<Transaction>;
  updateSharedFields(
    id: string,
    fields: SharedTransactionPatchFields,
    updatedAt: Date,
  ): Promise<void>;
  cancelTransaction(
    id: string,
    cancelledByUserId: string,
    reason: string | null,
    cancelledAt: Date,
  ): Promise<void>;
  detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    updatedAt: Date,
  ): Promise<void>;
  deleteOwnerlessByIds(transactionIds: readonly string[]): Promise<void>;
  deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void>;
  deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void>;
  countActiveByCategory(ownerUserId: string, categoryId?: string): Promise<Map<string, number>>;
  countAllByOwnerAndCategory(ownerUserId: string, categoryId: string): Promise<number>;
  reassignCategory(
    ownerUserId: string,
    fromCategoryId: string,
    toCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void>;
  getLedgerAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>>;
  findDuplicateCandidates(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<DuplicateCandidateTransactionDto[]>;
  getSummariesByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>>;
  setImportedDocumentId(
    id: string,
    ownerUserId: string,
    importedDocumentId: string,
    updatedAt: Date,
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
