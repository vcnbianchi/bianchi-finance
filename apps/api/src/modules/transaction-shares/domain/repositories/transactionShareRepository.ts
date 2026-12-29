import type { InvitationStatus } from '@bianchi-finance/shared';
import type { TransactionShare } from '../entities/transactionShare.js';

export interface ShareAmountPatch {
  shareAmountCents?: number;
  confirmedShareAmountCents?: number | null;
  refundedShareAmountCents?: number;
  sharePercentageBps?: number | null;
  invitationStatus?: InvitationStatus;
  categoryId?: string | null;
  privateNotes?: string | null;
  respondedAt?: Date | null;
  updatedAt: Date;
}

export interface TransactionShareRepository {
  createMany(shares: readonly TransactionShare[]): Promise<TransactionShare[]>;
  findById(shareId: string): Promise<TransactionShare | null>;
  findByIdAndParticipantNonOwnerForUpdate(
    shareId: string,
    participantUserId: string,
  ): Promise<TransactionShare | null>;
  findByTransactionIdAndParticipantForUpdate(
    transactionId: string,
    participantUserId: string,
  ): Promise<TransactionShare | null>;
  findByTransactionIds(transactionIds: readonly string[]): Promise<TransactionShare[]>;
  findPendingByParticipant(participantUserId: string): Promise<TransactionShare[]>;
  findActiveByParticipant(participantUserId: string): Promise<TransactionShare[]>;
  findNonOwnerActiveSharesBetween(
    userA: string,
    userB: string,
  ): Promise<TransactionShare[]>;
  findConfirmedNonOwnerSharesInvolvingUser(userId: string): Promise<TransactionShare[]>;
  findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<TransactionShare[]>;
  findTransactionIdsByParticipantOrEmail(
    userId: string,
    emailNormalized: string,
  ): Promise<string[]>;
  findPreservedOwnedSharedTransactionIds(ownerUserId: string): Promise<string[]>;
  findOwnerlessOrphanTransactionIds(): Promise<string[]>;
  updateById(shareId: string, patch: ShareAmountPatch): Promise<void>;
  commitAcceptedGuestConfirmedAmounts(transactionId: string, updatedAt: Date): Promise<void>;
  deleteByIdAndTransaction(shareId: string, transactionId: string): Promise<void>;
  linkPendingByEmail(userId: string, emailNormalized: string, updatedAt: Date): Promise<void>;
  anonymizeOwnerSharesForTransactions(
    transactionIds: readonly string[],
    updatedAt: Date,
  ): Promise<void>;
  anonymizeNonOwnerSharesForUser(
    userId: string,
    emailNormalized: string,
    updatedAt: Date,
  ): Promise<void>;
  hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean>;
  findNonOwnerCategorizedShares(
    participantUserId: string,
    categoryId?: string,
  ): Promise<Array<{ transactionId: string; categoryId: string }>>;
  syncOwnerShareCategory(
    ownerUserId: string,
    transactionId: string,
    categoryId: string | null,
    updatedAt: Date,
  ): Promise<void>;
  reassignCategory(
    participantUserId: string,
    deletedCategoryId: string,
    replacementCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void>;
}
