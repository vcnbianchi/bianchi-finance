import type { ExpenseAdjustment } from '../entities/expenseAdjustment.js';

export interface TransactionAdjustmentTotals {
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
  ): Promise<Map<string, TransactionAdjustmentTotals>>;
  findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]>;
  create(adjustment: ExpenseAdjustment): Promise<ExpenseAdjustment>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
