import { safeAddCents, type BankCode, type DashboardAccountBalanceDto } from '@bianchi-finance/shared';

/**
 * Outgoing port implemented by modules that move money in/out of Accounts
 * (`transactions`, `expense-adjustments`, `settlements`) and registered on AccountsModule
 * so Accounts stays 100% independent (DAG Level 0, ADR-0007).
 */
export interface AccountBalanceFlowProvider {
  getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>>;
}

export class AccountBalanceFlowRegistry implements AccountBalanceFlowProvider {
  private readonly providers: AccountBalanceFlowProvider[] = [];

  public register(provider: AccountBalanceFlowProvider): void {
    if (!this.providers.includes(provider)) {
      this.providers.push(provider);
    }
  }

  public async getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>> {
    const partials = await Promise.all(
      this.providers.map((provider) => provider.getAccountFlowDeltas(ownerUserId, accountId)),
    );
    const merged = new Map<string, number>();
    for (const partial of partials) {
      for (const [id, delta] of partial.entries()) {
        merged.set(id, safeAddCents(merged.get(id) ?? 0, delta));
      }
    }
    return merged;
  }
}

export interface AccountSummary {
  id: string;
  ownerUserId: string;
  bankCode: BankCode;
  currencyCode: string;
}

/**
 * Public port exposed by Accounts for other domain modules and BFF Dashboard.
 */
export interface AccountPort {
  assertOwned(accountId: string, ownerUserId: string, message?: string): Promise<AccountSummary>;
  findBankCodeById(accountId: string, ownerUserId: string): Promise<BankCode | null>;
  listActiveAccountsWithBalances(ownerUserId: string): Promise<DashboardAccountBalanceDto[]>;
}
