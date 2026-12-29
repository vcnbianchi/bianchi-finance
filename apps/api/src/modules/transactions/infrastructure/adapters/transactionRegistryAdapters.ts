import type { AccountBalanceFlowProvider } from '../../../accounts/index.js';
import type { CategoryUsageProvider } from '../../../categories/index.js';
import type { StatementFlowDelta, StatementFlowProvider } from '../../../statements/index.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';

export class TransactionAccountFlowAdapter implements AccountBalanceFlowProvider {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  public async getAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    return this.transactionRepository.getAccountFlowDeltas(ownerUserId, accountId);
  }
}

export class TransactionCategoryUsageAdapter implements CategoryUsageProvider {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  public async getCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeOnly = true,
  ): Promise<Map<string, number>> {
    return this.transactionRepository.countByCategory(ownerUserId, categoryId, activeOnly);
  }
}

export class TransactionStatementFlowAdapter implements StatementFlowProvider {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  public async getStatementFlows(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Map<string, StatementFlowDelta>> {
    return this.transactionRepository.getStatementFlows(ownerUserId, statementIds);
  }
}
