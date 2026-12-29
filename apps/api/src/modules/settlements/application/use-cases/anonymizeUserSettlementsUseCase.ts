import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';

/**
 * Runs at priority 15 on AccountDeletionRequestedEvent (after TransactionShares at 10,
 * before Accounts at 60) to purge orphan settlements and anonymize party links (SEC-10 / LGPD).
 */
export class AnonymizeUserSettlementsOnAccountDeletionUseCase {
  constructor(private readonly settlementRepository: SettlementRepository) {}

  public async execute(userId: string): Promise<void> {
    await this.settlementRepository.deleteOrphansForDeletedUser(userId);
    await this.settlementRepository.anonymizeUserLinks(userId);
  }
}
