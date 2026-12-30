import type { SplitRule, TransactionType } from '@bianchi-finance/shared';
import type { Transaction } from '../entities/transaction.js';

export interface TransactionQueryFilter {
  ownerUserId: string;
  startDate?: string;
  endDate?: string;
  type?: TransactionType;
  financialAccountId?: string;
  statementIds?: readonly string[];
  statementId?: string;
  categoryId?: string;
  search?: string;
  page: number;
  pageSize: number;
}

export interface TransactionPageAggregates {
  totalItems: number;
  totalIncomeCents: number;
  grossExpenseCents: number;
  totalTransfersCents: number;
  totalStatementPaymentsCents: number;
  matchingExpenseIds: string[];
}

export interface TransactionPageResult {
  transactions: Transaction[];
  aggregates: TransactionPageAggregates;
}

export interface TransactionUpdateFields {
  type: TransactionType;
  description: string;
  amountCents: number;
  currencyCode: string;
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
  findPage(filter: TransactionQueryFilter): Promise<TransactionPageResult>;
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
    expectedVersion?: number,
  ): Promise<Transaction>;
  updateSharedFields(
    id: string,
    fields: SharedTransactionPatchFields,
    updatedAt: Date,
    expectedVersion?: number,
  ): Promise<void>;
  updateOwnerPrivateMetadata(
    id: string,
    fields: { categoryId?: string | null; privateNotes?: string | null },
    updatedAt: Date,
  ): Promise<void>;
  cancelTransaction(
    id: string,
    cancelledByUserId: string,
    reason: string | null,
    cancelledAt: Date,
    expectedVersion?: number,
  ): Promise<void>;
  bumpVersion(id: string, updatedAt: Date): Promise<void>;
  detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    updatedAt: Date,
  ): Promise<void>;
  deleteOwnerlessByIds(transactionIds: readonly string[]): Promise<void>;
  deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void>;
  deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void>;
  countByCategory(ownerUserId: string, categoryId?: string, activeOnly?: boolean): Promise<Map<string, number>>;
  reassignCategory(
    ownerUserId: string,
    fromCategoryId: string,
    toCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void>;
  getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>>;
  getStatementFlows(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Map<string, { expensesCents: number; paidAmountCents: number }>>;
  findDuplicateCandidateRows(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<Transaction[]>;
  findActiveByImportNaturalKeys(ownerUserId: string, naturalKeys: readonly string[]): Promise<Transaction[]>;
  findActiveSummariesByIds(ownerUserId: string, transactionIds: readonly string[]): Promise<Transaction[]>;
  setImportedDocumentId(
    id: string,
    ownerUserId: string,
    importedDocumentId: string,
    updatedAt: Date,
    importNaturalKey?: string | null,
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
