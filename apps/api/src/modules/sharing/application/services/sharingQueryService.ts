import type { ParticipantBalanceDto } from '@bianchi-finance/shared';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';
import type {
  ConfirmedNonOwnerShareSummary,
  SharingQueryPort,
} from '../ports/sharingQueryPort.js';
import type { ParticipantBalanceService } from '../use-cases/settlementUseCases.js';

export class SharingQueryService implements SharingQueryPort {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly participantBalanceService: ParticipantBalanceService,
  ) {}

  public async findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<ConfirmedNonOwnerShareSummary[]> {
    if (transactionIds.length === 0) return [];
    const shares = await this.shareRepository.findConfirmedNonOwnerSharesByTransactionIds(
      transactionIds,
    );

    return shares
      .filter((s) => s.participantUserId !== null && s.confirmedShareAmountCents !== null)
      .map((s) => ({
        transactionId: s.transactionId,
        ownerUserId: s.ownerUserId,
        participantUserId: s.participantUserId!,
        confirmedShareAmountCents: s.confirmedShareAmountCents!,
        refundedShareAmountCents: s.refundedShareAmountCents,
        categoryId: s.categoryId,
      }));
  }

  public async findConfirmedGuestSharesForUser(
    userId: string,
  ): Promise<ConfirmedNonOwnerShareSummary[]> {
    const shares = await this.shareRepository.findConfirmedNonOwnerSharesInvolvingUser(userId);
    return shares
      .filter(
        (s) =>
          s.participantUserId === userId &&
          s.role !== 'owner' &&
          s.confirmedShareAmountCents !== null,
      )
      .map((s) => ({
        transactionId: s.transactionId,
        ownerUserId: s.ownerUserId,
        participantUserId: s.participantUserId!,
        confirmedShareAmountCents: s.confirmedShareAmountCents!,
        refundedShareAmountCents: s.refundedShareAmountCents,
        categoryId: s.categoryId,
      }));
  }

  public async listParticipantBalances(userId: string): Promise<ParticipantBalanceDto[]> {
    return this.participantBalanceService.loadParticipantBalances(userId);
  }
}
