import type { Settlement } from '../entities/settlement.js';

export interface SettlementRepository {
  create(settlement: Settlement): Promise<Settlement>;
  findByIdForPartyForUpdate(settlementId: string, partyUserId: string): Promise<Settlement | null>;
  findRecentByParty(partyUserId: string, limit: number): Promise<Settlement[]>;
  findAllActiveBetweenPartiesForUser(userId: string): Promise<Settlement[]>;
  existsLinkedToTransactionAndParticipant(
    transactionId: string,
    participantUserId: string | null,
  ): Promise<boolean>;
  hasAnyBetweenUsers(userA: string, userB: string): Promise<boolean>;
  updatePartyFinancialAccount(
    settlementId: string,
    isPayer: boolean,
    financialAccountId: string | null,
  ): Promise<Settlement>;
  getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>>;
  deleteOrphansForDeletedUser(userId: string): Promise<void>;
  anonymizeUserLinks(userId: string): Promise<void>;
}
