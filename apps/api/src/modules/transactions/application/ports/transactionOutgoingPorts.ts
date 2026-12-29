export interface TransactionAdjustmentTotals {
  refundedCents: number;
  reimbursedCents: number;
}

/**
 * Outgoing port implemented by `transaction-shares` so Transactions checks accepted guest shares
 * before direct deletion without importing `transaction-shares` (ADR-0007).
 */
export interface TransactionDeletionGuardProvider {
  hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean>;
}

export class TransactionDeletionGuardRegistry implements TransactionDeletionGuardProvider {
  private readonly providers: TransactionDeletionGuardProvider[] = [];

  public register(provider: TransactionDeletionGuardProvider): void {
    if (!this.providers.includes(provider)) {
      this.providers.push(provider);
    }
  }

  public async hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean> {
    for (const provider of this.providers) {
      if (await provider.hasAcceptedGuestShares(transactionIds)) {
        return true;
      }
    }
    return false;
  }
}

/**
 * Outgoing port implemented by `expense-adjustments` so Transactions can compute net amounts,
 * guard against reducing below adjustments, and reconcile adjustment statements without
 * importing `expense-adjustments` (ADR-0007).
 */
export interface TransactionAdjustmentQueryProvider {
  getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, TransactionAdjustmentTotals>>;
  getTotalsByTransactionId(transactionId: string): Promise<TransactionAdjustmentTotals>;
  findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]>;
  findStatementIdsByTransactionId(transactionId: string): Promise<string[]>;
}

export class TransactionAdjustmentQueryRegistry implements TransactionAdjustmentQueryProvider {
  private provider: TransactionAdjustmentQueryProvider | null = null;

  public register(provider: TransactionAdjustmentQueryProvider): void {
    this.provider = provider;
  }

  public async getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, TransactionAdjustmentTotals>> {
    if (!this.provider || transactionIds.length === 0) return new Map();
    return this.provider.getTotalsByTransactionIds(ownerUserId, transactionIds);
  }

  public async getTotalsByTransactionId(
    transactionId: string,
  ): Promise<TransactionAdjustmentTotals> {
    if (!this.provider) return { refundedCents: 0, reimbursedCents: 0 };
    return this.provider.getTotalsByTransactionId(transactionId);
  }

  public async findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]> {
    if (!this.provider || transactionIds.length === 0) return [];
    return this.provider.findStatementIdsByTransactionIds(ownerUserId, transactionIds);
  }

  public async findStatementIdsByTransactionId(transactionId: string): Promise<string[]> {
    if (!this.provider) return [];
    return this.provider.findStatementIdsByTransactionId(transactionId);
  }
}
