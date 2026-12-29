import type { AccountBalanceFlowProvider } from '../../../accounts/index.js';
import type { ParticipantRemovalGuardProvider } from '../../../transaction-shares/index.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';

export class SettlementsAccountFlowAdapter implements AccountBalanceFlowProvider {
  constructor(private readonly settlementRepository: SettlementRepository) {}

  public async getAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    return this.settlementRepository.getAccountFlowDeltas(ownerUserId, accountId);
  }
}

export class SettlementsParticipantRemovalGuardAdapter implements ParticipantRemovalGuardProvider {
  constructor(private readonly settlementRepository: SettlementRepository) {}

  public async hasLinkedSettlement(
    transactionId: string,
    participantUserId: string | null,
  ): Promise<boolean> {
    return this.settlementRepository.existsLinkedToTransactionAndParticipant(
      transactionId,
      participantUserId,
    );
  }
}
