import type {
  AccountExternalFlowPort,
  LedgerSharingPort,
  SharedTransactionGuardPort,
} from '../../../ledger/index.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';

export class SharingAccountExternalFlowAdapter implements AccountExternalFlowPort {
  constructor(private readonly settlementRepository: SettlementRepository) {}

  public async getExternalAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    return this.settlementRepository.getAccountFlowDeltas(ownerUserId, accountId);
  }
}

export class SharingTransactionGuardAdapter implements SharedTransactionGuardPort {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly ledgerSharingPort: LedgerSharingPort,
  ) {}

  public async hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean> {
    return this.shareRepository.hasAcceptedGuestShares(transactionIds);
  }

  public async getExternalCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeTransactionsOnly = true,
  ): Promise<Map<string, number>> {
    const categorizedShares = await this.shareRepository.findNonOwnerCategorizedShares(
      ownerUserId,
      categoryId,
    );
    if (categorizedShares.length === 0) {
      return new Map();
    }

    let validShares = categorizedShares;
    if (activeTransactionsOnly) {
      const txMap = await this.ledgerSharingPort.findTransactionsByIds(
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
