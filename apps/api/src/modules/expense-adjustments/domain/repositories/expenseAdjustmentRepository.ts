import type { ExpenseAdjustment } from '../entities/expenseAdjustment.js';

export interface AdjustmentTotals {
  refundedCents: number;
  reimbursedCents: number;
}

export interface ExpenseAdjustmentRepository {
  findByTransactionIdAndOwner(
    transactionId: string,
    ownerUserId: string,
  ): Promise<ExpenseAdjustment[]>;
  getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, AdjustmentTotals>>;
  getTotalsByTransactionId(transactionId: string): Promise<AdjustmentTotals>;
  findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]>;
  findStatementIdsByTransactionId(transactionId: string): Promise<string[]>;
  findAccountEntriesByOwner(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Array<{ originalTransactionId: string; financialAccountId: string; amountCents: number }>>;
  findStatementRefundEntries(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Array<{ originalTransactionId: string; statementId: string; amountCents: number }>>;
  create(adjustment: ExpenseAdjustment): Promise<ExpenseAdjustment>;
  deleteByOwnerAndTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
