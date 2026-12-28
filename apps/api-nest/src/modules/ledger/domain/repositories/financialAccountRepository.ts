import type { FinancialAccount } from '../entities/financialAccount.js';

export interface FinancialAccountRepository {
  findAllByOwner(ownerUserId: string): Promise<FinancialAccount[]>;
  findByIdAndOwner(id: string, ownerUserId: string): Promise<FinancialAccount | null>;
  create(account: FinancialAccount): Promise<FinancialAccount>;
  save(account: FinancialAccount): Promise<FinancialAccount>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
