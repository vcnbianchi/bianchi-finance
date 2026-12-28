/**
 * Optional outgoing port implemented by Sharing (Fatia 4) so Ledger can check
 * accepted guest shares and private share category usage without importing Sharing (ADR-0005).
 */
export interface SharedTransactionGuardPort {
  hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean>;
  getExternalCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeTransactionsOnly?: boolean,
  ): Promise<Map<string, number>>;
}

export class NoopSharedTransactionGuardPort implements SharedTransactionGuardPort {
  public async hasAcceptedGuestShares(): Promise<boolean> {
    return false;
  }

  public async getExternalCategoryUsageCounts(): Promise<Map<string, number>> {
    return new Map();
  }
}
