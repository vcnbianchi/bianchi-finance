/**
 * Optional outgoing port implemented by Sharing (Fatia 4) to provide Settlement cashflow
 * deltas per Financial Account without coupling Ledger to Sharing (ADR-0005).
 */
export interface AccountExternalFlowPort {
  getExternalAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>>;
}

export class NoopAccountExternalFlowPort implements AccountExternalFlowPort {
  public async getExternalAccountFlowDeltas(): Promise<Map<string, number>> {
    return new Map();
  }
}

export class AccountExternalFlowRegistry implements AccountExternalFlowPort {
  private readonly providers: AccountExternalFlowPort[] = [];

  public register(provider: AccountExternalFlowPort): void {
    if (!this.providers.includes(provider)) {
      this.providers.push(provider);
    }
  }

  public async getExternalAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    const merged = new Map<string, number>();
    for (const provider of this.providers) {
      const partial = await provider.getExternalAccountFlowDeltas(ownerUserId, accountId);
      for (const [id, delta] of partial.entries()) {
        merged.set(id, (merged.get(id) ?? 0) + delta);
      }
    }
    return merged;
  }
}
