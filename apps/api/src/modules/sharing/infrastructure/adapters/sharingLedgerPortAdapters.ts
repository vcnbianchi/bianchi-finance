import type { AccountBalanceFlowProvider } from '../../../accounts/index.js';
import type { CategoryUsageProvider } from '../../../categories/index.js';
import type {
  TransactionDeletionGuardProvider,
  TransactionPort,
} from '../../../transactions/index.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';

export class SharingAccountFlowAdapter implements AccountBalanceFlowProvider {
  constructor(private readonly settlementRepository: SettlementRepository) {}

  public async getAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    return this.settlementRepository.getAccountFlowDeltas(ownerUserId, accountId);
  }
}

export class SharingTransactionDeletionGuardAdapter implements TransactionDeletionGuardProvider {
  constructor(private readonly shareRepository: TransactionShareRepository) {}

  public async hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean> {
    return this.shareRepository.hasAcceptedGuestShares(transactionIds);
  }
}

export class SharingCategoryUsageAdapter implements CategoryUsageProvider {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly transactionPort: TransactionPort,
  ) {}

  public async getCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeOnly = true,
  ): Promise<Map<string, number>> {
    const categorizedShares = await this.shareRepository.findNonOwnerCategorizedShares(
      ownerUserId,
      categoryId,
    );
    if (categorizedShares.length === 0) {
      return new Map();
    }

    let validShares = categorizedShares;
    if (activeOnly) {
      const txMap = await this.transactionPort.findByIds(
        categorizedShares.map((s) => s.transactionId),
      );
      validShares = categorizedShares.filter((s) => {
        const tx = txMap.get(s.transactionId);
        return tx !== undefined && tx.cancelledAt === null;
      });
    }

    const counts = new Map<string, number>();
    for (const share of validShares) {
      counts.set(share.categoryId, (counts.get(share.categoryId) ?? 0) + 1);
    }
    return counts;
  }
}
