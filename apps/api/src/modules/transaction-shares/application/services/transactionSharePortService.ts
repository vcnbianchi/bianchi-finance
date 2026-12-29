import type { TransactionShare } from '../../domain/entities/transactionShare.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';
import type {
  ConfirmedNonOwnerShareSummary,
  TransactionSharePort,
  TransactionShareRelationSnapshot,
} from '../ports/transactionSharePort.js';

function toRelationSnapshot(share: TransactionShare): TransactionShareRelationSnapshot {
  return {
    id: share.id,
    transactionId: share.transactionId,
    ownerUserId: share.ownerUserId,
    participantUserId: share.participantUserId,
    role: share.role,
    invitationStatus: share.invitationStatus,
    isActiveParticipant: share.isActiveParticipant(),
  };
}

function toConfirmedSummaries(
  shares: readonly TransactionShare[],
): ConfirmedNonOwnerShareSummary[] {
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

export class TransactionSharePortService implements TransactionSharePort {
  constructor(private readonly shareRepository: TransactionShareRepository) {}

  public async findRelationSnapshotsByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<TransactionShareRelationSnapshot[]> {
    if (transactionIds.length === 0) return [];
    const shares = await this.shareRepository.findByTransactionIds(transactionIds);
    return shares.map(toRelationSnapshot);
  }

  public async findNonOwnerActiveSharesBetween(
    userA: string,
    userB: string,
  ): Promise<TransactionShareRelationSnapshot[]> {
    const shares = await this.shareRepository.findNonOwnerActiveSharesBetween(userA, userB);
    return shares.map(toRelationSnapshot);
  }

  public async findConfirmedNonOwnerSharesInvolvingUser(
    userId: string,
  ): Promise<ConfirmedNonOwnerShareSummary[]> {
    const shares = await this.shareRepository.findConfirmedNonOwnerSharesInvolvingUser(userId);
    return toConfirmedSummaries(shares);
  }

  public async findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<ConfirmedNonOwnerShareSummary[]> {
    if (transactionIds.length === 0) return [];
    const shares =
      await this.shareRepository.findConfirmedNonOwnerSharesByTransactionIds(transactionIds);
    return toConfirmedSummaries(shares);
  }

  public async findConfirmedGuestSharesForUser(
    userId: string,
  ): Promise<ConfirmedNonOwnerShareSummary[]> {
    const shares = await this.shareRepository.findConfirmedNonOwnerSharesInvolvingUser(userId);
    return toConfirmedSummaries(
      shares.filter((s) => s.participantUserId === userId && s.role !== 'owner'),
    );
  }
}
