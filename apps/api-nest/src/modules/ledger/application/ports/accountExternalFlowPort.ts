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
