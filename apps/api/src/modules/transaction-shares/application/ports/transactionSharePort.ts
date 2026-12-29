import type { InvitationStatus, ParticipantRole } from '@bianchi-finance/shared';

export interface ConfirmedNonOwnerShareSummary {
  transactionId: string;
  ownerUserId: string | null;
  participantUserId: string;
  confirmedShareAmountCents: number;
  refundedShareAmountCents: number;
  categoryId: string | null;
}

export interface TransactionShareRelationSnapshot {
  id: string;
  transactionId: string;
  ownerUserId: string | null;
  participantUserId: string | null;
  role: ParticipantRole;
  invitationStatus: InvitationStatus;
  isActiveParticipant: boolean;
}

/**
 * Public read-only query port exposed by TransactionShares so Settlements and BFF Dashboard
 * can read share relationships and confirmed non-owner shares without touching Drizzle schemas.
 */
export interface TransactionSharePort {
  findRelationSnapshotsByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<TransactionShareRelationSnapshot[]>;
  findNonOwnerActiveSharesBetween(
    userA: string,
    userB: string,
  ): Promise<TransactionShareRelationSnapshot[]>;
  findConfirmedNonOwnerSharesInvolvingUser(userId: string): Promise<ConfirmedNonOwnerShareSummary[]>;
  findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<ConfirmedNonOwnerShareSummary[]>;
  findConfirmedGuestSharesForUser(userId: string): Promise<ConfirmedNonOwnerShareSummary[]>;
}
