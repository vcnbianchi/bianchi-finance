import {
  ANONYMIZED_USER_LABEL,
  calculateProportionalRefundCents,
  isAnonymizedPlaceholderEmail,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import {
  ConflictError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { AuditLogPort, StoredAuditShareDiff } from '../../../audit/index.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type { ExpenseAdjustmentRecordedPayload } from '../../../expense-adjustments/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';

export class LinkPendingInvitationsOnUserRegisteredUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(userId: string, emailNormalized: string): Promise<void> {
    await this.shareRepository.linkPendingByEmail(userId, emailNormalized, this.clock.now());
  }
}

export class SyncOwnerShareCategoryUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(
    ownerUserId: string,
    transactionId: string,
    categoryId: string | null,
  ): Promise<void> {
    await this.shareRepository.syncOwnerShareCategory(
      ownerUserId,
      transactionId,
      categoryId,
      this.clock.now(),
    );
  }
}

export class ReassignShareCategoryUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(
    ownerUserId: string,
    deletedCategoryId: string,
    replacementCategoryId: string | null,
  ): Promise<void> {
    await this.shareRepository.reassignCategory(
      ownerUserId,
      deletedCategoryId,
      replacementCategoryId,
      this.clock.now(),
    );
  }
}

/**
 * Applies proportional Refunds and validates Owner Reimbursement headroom on shared expenses
 * synchronously inside the Ledger ACID transaction via ExpenseAdjustmentRecordedEvent (ADR-0005 / CA-06 / DP-01).
 */
export class ApplySharedExpenseAdjustmentUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly userDirectoryPort: UserDirectoryPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly clock: Clock,
  ) {}

  public async execute(payload: ExpenseAdjustmentRecordedPayload): Promise<void> {
    if (!payload.isSharedTransaction) {
      return;
    }

    const shareRows = await this.shareRepository.findByTransactionIds([payload.transactionId]);

    if (payload.kind === 'reimbursement') {
      const nonOwnerNetConfirmedCents = shareRows
        .filter(
          (s) =>
            s.role !== 'owner' &&
            s.isActiveParticipant() &&
            s.confirmedShareAmountCents !== null,
        )
        .reduce((sum, s) => sum + s.netConfirmedShareAmountCents(), 0);

      const ownerRemainingCents = Math.max(
        0,
        payload.grossAmountCents -
          payload.existingRefundsCents -
          nonOwnerNetConfirmedCents -
          payload.existingReimbursementsCents,
      );

      if (payload.amountCents > ownerRemainingCents) {
        throw new ValidationError(
          'O reembolso não pode ultrapassar a sua cota líquida restante nesta despesa compartilhada.',
          'REIMBURSEMENT_EXCEEDS_OWNER_SHARE',
        );
      }
      return;
    }

    // kind === 'refund' on a shared expense:
    if (shareRows.some((s) => s.invitationStatus === 'pending_reconfirmation')) {
      throw new ConflictError(
        'Há participantes aguardando reconfirmação de alteração nesta transação. Aguarde a reconfirmação antes de registrar um estorno proporcional.',
        'REFUND_BLOCKED_BY_PENDING_RECONFIRMATION',
      );
    }

    const eligibleRows = shareRows.filter((s) => s.invitationStatus !== 'declined');
    const declinedTotalCents = shareRows
      .filter((s) => s.invitationStatus === 'declined')
      .reduce((sum, s) => sum + s.netShareAmountCents(), 0);

    const ownerIndex = Math.max(
      0,
      eligibleRows.findIndex((s) => s.role === 'owner'),
    );

    const remainingNetWeights = eligibleRows.map((s, idx) => {
      const ownRemaining = s.netShareAmountCents();
      return idx === ownerIndex ? ownRemaining + declinedTotalCents : ownRemaining;
    });

    let proportionalRefunds: number[];
    try {
      proportionalRefunds = calculateProportionalRefundCents(
        payload.amountCents,
        remainingNetWeights,
        ownerIndex,
      );
    } catch {
      throw new ValidationError(
        'Não foi possível ratear proporcionalmente este valor de estorno entre as cotas restantes.',
        'PROPORTIONAL_REFUND_FAILED',
      );
    }

    const ownerRow = eligibleRows[ownerIndex];
    const ownerDeltaRefund = proportionalRefunds[ownerIndex] ?? 0;
    if (ownerRow && payload.existingReimbursementsCents > 0) {
      const nonOwnerPostRefundConfirmedCents = eligibleRows
        .filter((s) => s.role !== 'owner' && s.invitationStatus === 'accepted')
        .reduce((sum, s) => {
          const idx = eligibleRows.indexOf(s);
          const delta = proportionalRefunds[idx] ?? 0;
          const confirmed = s.confirmedShareAmountCents ?? s.shareAmountCents;
          return sum + Math.max(0, confirmed - (s.refundedShareAmountCents + delta));
        }, 0);

      const ownerPostRefundNetCents = Math.max(
        0,
        payload.grossAmountCents -
          (payload.existingRefundsCents + payload.amountCents) -
          nonOwnerPostRefundConfirmedCents,
      );

      if (payload.existingReimbursementsCents > ownerPostRefundNetCents) {
        throw new ConflictError(
          'Este estorno reduziria sua cota líquida abaixo do reembolso já registrado nesta despesa compartilhada.',
          'REFUND_CONFLICTS_WITH_REIMBURSEMENT',
        );
      }
    }

    const participantIds = eligibleRows
      .map((s) => s.participantUserId)
      .filter((id): id is string => id !== null);
    const usersById = await this.userDirectoryPort.findByIds(participantIds);

    const now = this.clock.now();
    const auditShareDiffs: StoredAuditShareDiff[] = [];

    for (let i = 0; i < eligibleRows.length; i += 1) {
      const s = eligibleRows[i]!;
      const rawDelta = proportionalRefunds[i]!;
      const ownCap = s.netShareAmountCents();
      const deltaRefund = Math.min(rawDelta, ownCap);
      if (deltaRefund <= 0 && ownerDeltaRefund <= 0) continue;
      if (deltaRefund <= 0) continue;

      const prevNet = ownCap;
      const nextRefunded = s.refundedShareAmountCents + deltaRefund;
      const nextNet = Math.max(0, prevNet - deltaRefund);

      await this.shareRepository.updateById(s.id, {
        refundedShareAmountCents: nextRefunded,
        updatedAt: now,
      });

      const isAnonymized =
        s.participantUserId === null && isAnonymizedPlaceholderEmail(s.invitedEmailNormalized);
      const hasAccepted = s.invitationStatus === 'accepted';
      const participantName = s.participantUserId
        ? (usersById.get(s.participantUserId)?.name ?? null)
        : null;

      auditShareDiffs.push({
        shareId: s.id,
        participantUserId: s.participantUserId,
        displayName: isAnonymized
          ? ANONYMIZED_USER_LABEL
          : hasAccepted
            ? (participantName ?? ANONYMIZED_USER_LABEL)
            : s.invitedEmailNormalized,
        ...(isAnonymized ? {} : { invitedEmail: s.invitedEmailNormalized }),
        role: s.role,
        visibilityScope: s.visibilityScope,
        shareAmountCentsBefore: prevNet,
        shareAmountCentsAfter: nextNet,
        statusBefore: s.invitationStatus,
        statusAfter: s.invitationStatus,
      });
    }

    const prevNetTotal = payload.grossAmountCents - payload.existingRefundsCents;
    const nextNetTotal = Math.max(0, prevNetTotal - payload.amountCents);

    await this.auditLogPort.record({
      entityType: 'transaction',
      entityId: payload.transactionId,
      transactionId: payload.transactionId,
      actorUserId: payload.actorUserId,
      action: 'refund_applied',
      changes: {
        totalAmountCents: { before: prevNetTotal, after: nextNetTotal },
        shares: auditShareDiffs,
      },
    });
  }
}

/**
 * Runs at high priority (priority 10) on AccountDeletionRequestedEvent BEFORE Ledger cleanup:
 * 1. Detaches preserved owned shared transactions (where another active participant exists) & anonymizes owner shares
 * 2. Anonymizes all non-owner shares referencing the deleted user or their e-mail
 * 3. Scrubs PII of the deleted user from audit_entries via AuditLogPort
 * 4. Deletes orphan settlements and scrubs actor links on surviving settlements
 * 5. Purges ownerless shared transactions whose final surviving active participant just deleted their account
 */
export class AnonymizeUserSharingOnAccountDeletionUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly settlementRepository: SettlementRepository,
    private readonly transactionPort: TransactionPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly clock: Clock,
  ) {}

  public async execute(params: {
    userId: string;
    userName: string;
    emailNormalized: string;
  }): Promise<void> {
    const now = this.clock.now();

    // 1. Collect all shared transaction IDs involving this user (owned or guest) before mutations.
    const guestTxIds = await this.shareRepository.findTransactionIdsByParticipantOrEmail(
      params.userId,
      params.emailNormalized,
    );

    // 2. Find preserved shared transactions owned by this user with at least one other active participant.
    const preservedOwnedSharedIds =
      await this.shareRepository.findPreservedOwnedSharedTransactionIds(params.userId);

    // 3. Detach all private Owner fields from preserved shared transactions & anonymize Owner share.
    if (preservedOwnedSharedIds.length > 0) {
      for (const txId of preservedOwnedSharedIds) {
        await this.transactionPort.lockByIdForUpdate(txId);
      }
      await this.transactionPort.detachPreservedSharedTransactionsForDeletedOwner(
        params.userId,
        preservedOwnedSharedIds,
        now,
      );
      await this.shareRepository.anonymizeOwnerSharesForTransactions(preservedOwnedSharedIds, now);
    }

    // 4. Anonymize all non-owner shares referencing this user or their e-mail.
    await this.shareRepository.anonymizeNonOwnerSharesForUser(
      params.userId,
      params.emailNormalized,
      now,
    );

    // 5. Scrub PII of this user from audit_entries scoped strictly to candidate transactions & actor rows.
    const candidateTransactionIds = Array.from(
      new Set([...preservedOwnedSharedIds, ...guestTxIds]),
    );
    await this.auditLogPort.scrubUserPii({
      userId: params.userId,
      userName: params.userName,
      emailNormalized: params.emailNormalized,
      preservedOwnedTransactionIds: preservedOwnedSharedIds,
      candidateTransactionIds,
    });

    // 6. Purge ownerless shared transactions whose final surviving active participant just deleted their account.
    const orphanOwnerlessTxIds = await this.shareRepository.findOwnerlessOrphanTransactionIds();
    if (orphanOwnerlessTxIds.length > 0) {
      await this.transactionPort.deleteOwnerlessByIds(orphanOwnerlessTxIds);
    }

    // 7. Delete orphan settlements where counterparty is already deleted, and scrub actor links on surviving ones.
    await this.settlementRepository.deleteOrphansForDeletedUser(params.userId);
    await this.settlementRepository.anonymizeUserLinks(params.userId);
  }
}
