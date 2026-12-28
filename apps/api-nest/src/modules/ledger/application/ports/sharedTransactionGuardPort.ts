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

export class SharedTransactionGuardRegistry implements SharedTransactionGuardPort {
  private readonly providers: SharedTransactionGuardPort[] = [];

  public register(provider: SharedTransactionGuardPort): void {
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

  public async getExternalCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeTransactionsOnly?: boolean,
  ): Promise<Map<string, number>> {
    const merged = new Map<string, number>();
    for (const provider of this.providers) {
      const partial = await provider.getExternalCategoryUsageCounts(
        ownerUserId,
        categoryId,
        activeTransactionsOnly,
      );
      for (const [id, count] of partial.entries()) {
        merged.set(id, (merged.get(id) ?? 0) + count);
      }
    }
    return merged;
  }
}
