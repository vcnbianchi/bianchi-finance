import {
  ANONYMIZED_USER_LABEL,
  isAnonymizedPlaceholderEmail,
  type AuditAction,
  AuditShareDiffDto,
  InvitableParticipantRole,
  InvitationStatus,
  ParticipantRole,
  ShareInvitationDto,
  ShareableTransactionType,
  SharedAuditChangesDto,
  SharedAuditEntryDto,
  SharedParticipantSummaryDto,
  SharedTransactionFullParticipantViewDto,
  SharedTransactionOwnerViewDto,
  SharedTransactionRestrictedViewerDto,
  SharedTransactionViewDto,
  SplitRule,
  VisibilityScope,
} from '@bianchi-finance/shared';
import type { StoredAuditChanges } from '../../db/schema.js';

export interface ShareRecordWithUser {
  id: string;
  transactionId: string;
  ownerUserId: string | null;
  participantUserId: string | null;
  participantName: string | null;
  invitedEmailNormalized: string;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  invitationStatus: InvitationStatus;
  shareAmountCents: number;
  confirmedShareAmountCents: number | null;
  refundedShareAmountCents: number;
  sharePercentageBps: number | null;
  categoryId: string | null;
  privateNotes: string | null;
  createdAt: Date;
}

export interface SharedTransactionProjectionSource {
  id: string;
  ownerUserId: string | null;
  ownerName: string;
  type: ShareableTransactionType;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  splitRule: SplitRule;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  importedDocumentId: string | null;
  categoryId: string | null;
  privateNotes: string | null;
  installmentPurchaseId: string | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  shares: ShareRecordWithUser[];
}

export interface SharedTransactionAccess {
  actorShare: ShareRecordWithUser;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  canEditSharedFields: boolean;
  canManageParticipants: boolean;
}

export interface AuditEntryProjectionSource {
  id: string;
  action: AuditAction;
  actorUserId: string | null;
  actorName: string | null;
  changes: StoredAuditChanges;
  createdAt: Date;
}

/**
 * Central server-side Authorizer (ADR-0001 / SEC-04).
 * Allows participants with `accepted` or `pending_reconfirmation` status.
 * Returns null for unrelated, pending, declined, or removed users (mapped to 404).
 */
export function authorizeSharedTransactionAccess(
  actorUserId: string,
  shares: readonly ShareRecordWithUser[],
): SharedTransactionAccess | null {
  const actorShare = shares.find(
    (share) =>
      share.participantUserId === actorUserId &&
      (share.invitationStatus === 'accepted' ||
        share.invitationStatus === 'pending_reconfirmation'),
  );

  if (!actorShare) {
    return null;
  }

  return {
    actorShare,
    role: actorShare.role,
    visibilityScope: actorShare.visibilityScope,
    canEditSharedFields:
      (actorShare.role === 'owner' || actorShare.role === 'editor') &&
      actorShare.invitationStatus === 'accepted',
    canManageParticipants: actorShare.role === 'owner',
  };
}

function projectParticipantSummaries(
  shares: readonly ShareRecordWithUser[],
  viewerIsOwner: boolean,
): SharedParticipantSummaryDto[] {
  return shares.map((share) => {
    const isAnonymized =
      share.participantUserId === null && isAnonymizedPlaceholderEmail(share.invitedEmailNormalized);
    const hasAccepted =
      share.invitationStatus === 'accepted' ||
      share.invitationStatus === 'pending_reconfirmation';

    // Anti-enumeration (T-06 / Scenario 2) & LGPD anonymization (SEC-10):
    // never reveal a pending/declined user's registered name or a deleted user's old name/email.
    const displayName = isAnonymized
      ? ANONYMIZED_USER_LABEL
      : hasAccepted
        ? (share.participantName ?? ANONYMIZED_USER_LABEL)
        : viewerIsOwner
          ? share.invitedEmailNormalized
          : 'Participante convidado';

    const base: SharedParticipantSummaryDto = {
      shareId: share.id,
      displayName,
      role: share.role,
      visibilityScope: share.visibilityScope,
      invitationStatus: share.invitationStatus,
      shareAmountCents: share.shareAmountCents,
      confirmedShareAmountCents: share.confirmedShareAmountCents,
      refundedShareAmountCents: share.refundedShareAmountCents,
      sharePercentageBps: share.sharePercentageBps,
    };

    if (viewerIsOwner && !isAnonymized) {
      base.invitedEmail = share.invitedEmailNormalized;
    }

    return base;
  });
}

/**
 * Central server-side Field Projector (ADR-0001 / SEC-04 / Scenarios 2 & 3).
 * Explicitly whitelists every output key per ParticipantRole × VisibilityScope.
 */
export function projectSharedTransaction(
  access: SharedTransactionAccess,
  source: SharedTransactionProjectionSource,
): SharedTransactionViewDto {
  const { actorShare, role, visibilityScope } = access;
  const sharedBy = { id: source.ownerUserId, name: source.ownerName };
  const cancelledAt = source.cancelledAt ? source.cancelledAt.toISOString() : null;
  const cancellationReason = source.cancellationReason;
  const needsReconfirmation = actorShare.invitationStatus === 'pending_reconfirmation';

  if (role === 'owner') {
    const ownerView: SharedTransactionOwnerViewDto = {
      id: source.id,
      type: source.type,
      description: source.description,
      occurredOn: source.occurredOn,
      currencyCode: source.currencyCode,
      totalAmountCents: source.amountCents,
      splitRule: source.splitRule,
      sharedBy,
      viewerRole: 'owner',
      visibilityScope: 'full',
      myShare: {
        id: actorShare.id,
        shareAmountCents: actorShare.shareAmountCents,
        confirmedShareAmountCents: actorShare.confirmedShareAmountCents,
        refundedShareAmountCents: actorShare.refundedShareAmountCents,
        netShareAmountCents: Math.max(
          0,
          actorShare.shareAmountCents - actorShare.refundedShareAmountCents,
        ),
        sharePercentageBps: actorShare.sharePercentageBps,
        invitationStatus: actorShare.invitationStatus,
        needsReconfirmation,
        categoryId: actorShare.categoryId,
        privateNotes: actorShare.privateNotes,
      },
      ownerPrivate: {
        financialAccountId: source.financialAccountId,
        creditCardId: source.creditCardId,
        statementId: source.statementId,
        importedDocumentId: source.importedDocumentId,
        categoryId: source.categoryId,
        privateNotes: source.privateNotes,
      },
      participants: projectParticipantSummaries(source.shares, true),
      cancelledAt,
      cancellationReason,
      createdAt: source.createdAt.toISOString(),
      updatedAt: source.updatedAt.toISOString(),
    };
    return ownerView;
  }

  if (role === 'viewer' && visibilityScope === 'restricted') {
    // Restricted Viewer sees strictly description, date, who shared, cancellation state, and their own share/private fields.
    const restrictedView: SharedTransactionRestrictedViewerDto = {
      id: source.id,
      type: source.type,
      description: source.description,
      occurredOn: source.occurredOn,
      currencyCode: source.currencyCode,
      sharedBy,
      viewerRole: 'viewer',
      visibilityScope: 'restricted',
      myShare: {
        id: actorShare.id,
        shareAmountCents: actorShare.shareAmountCents,
        confirmedShareAmountCents: actorShare.confirmedShareAmountCents,
        refundedShareAmountCents: actorShare.refundedShareAmountCents,
        netShareAmountCents: Math.max(
          0,
          actorShare.shareAmountCents - actorShare.refundedShareAmountCents,
        ),
        invitationStatus: actorShare.invitationStatus,
        needsReconfirmation,
        categoryId: actorShare.categoryId,
        privateNotes: actorShare.privateNotes,
      },
      cancelledAt,
      cancellationReason,
      createdAt: source.createdAt.toISOString(),
      updatedAt: source.updatedAt.toISOString(),
    };
    return restrictedView;
  }

  // Accepted Editor or Viewer (full): sees shared fields + participants, ZERO Owner private fields.
  const fullParticipantView: SharedTransactionFullParticipantViewDto = {
    id: source.id,
    type: source.type,
    description: source.description,
    occurredOn: source.occurredOn,
    currencyCode: source.currencyCode,
    totalAmountCents: source.amountCents,
    splitRule: source.splitRule,
    sharedBy,
    viewerRole: role,
    visibilityScope: 'full',
    myShare: {
      id: actorShare.id,
      shareAmountCents: actorShare.shareAmountCents,
      confirmedShareAmountCents: actorShare.confirmedShareAmountCents,
      refundedShareAmountCents: actorShare.refundedShareAmountCents,
      netShareAmountCents: Math.max(
        0,
        actorShare.shareAmountCents - actorShare.refundedShareAmountCents,
      ),
      sharePercentageBps: actorShare.sharePercentageBps,
      invitationStatus: actorShare.invitationStatus,
      needsReconfirmation,
      categoryId: actorShare.categoryId,
      privateNotes: actorShare.privateNotes,
    },
    participants: projectParticipantSummaries(source.shares, false),
    cancelledAt,
    cancellationReason,
    createdAt: source.createdAt.toISOString(),
    updatedAt: source.updatedAt.toISOString(),
  };
  return fullParticipantView;
}

/**
 * Projects a pending Share Invitation strictly according to the invitee's VisibilityScope.
 */
export function projectShareInvitation(
  pendingShare: ShareRecordWithUser,
  source: SharedTransactionProjectionSource,
): ShareInvitationDto {
  const sharedBy = { id: source.ownerUserId, name: source.ownerName };
  const myNetShareAmountCents = Math.max(
    0,
    pendingShare.shareAmountCents - pendingShare.refundedShareAmountCents,
  );

  if (pendingShare.role === 'viewer' && pendingShare.visibilityScope === 'restricted') {
    return {
      shareId: pendingShare.id,
      transactionId: source.id,
      type: source.type,
      description: source.description,
      occurredOn: source.occurredOn,
      currencyCode: source.currencyCode,
      sharedBy,
      role: 'viewer',
      visibilityScope: 'restricted',
      invitationStatus: 'pending',
      myShareAmountCents: myNetShareAmountCents,
      createdAt: pendingShare.createdAt.toISOString(),
    };
  }

  return {
    shareId: pendingShare.id,
    transactionId: source.id,
    type: source.type,
    description: source.description,
    occurredOn: source.occurredOn,
    currencyCode: source.currencyCode,
    sharedBy,
    role: pendingShare.role as InvitableParticipantRole,
    visibilityScope: 'full',
    invitationStatus: 'pending',
    myShareAmountCents: myNetShareAmountCents,
    totalAmountCents: source.amountCents,
    splitRule: source.splitRule,
    participants: projectParticipantSummaries(source.shares, false),
    createdAt: pendingShare.createdAt.toISOString(),
  };
}

/**
 * Central server-side Field Projector for Audit Entries (SEC-04 / CA-04 / Scenario 8).
 * Guarantees that neither Owner private fields nor restricted total/other-participant data
 * ever appear in Audit Entry diffs returned to Editor or Viewer (restricted).
 */
export function projectAuditEntries(
  access: SharedTransactionAccess,
  source: SharedTransactionProjectionSource,
  entries: readonly AuditEntryProjectionSource[],
): SharedAuditEntryDto[] {
  const result: SharedAuditEntryDto[] = [];

  for (const entry of entries) {
    const raw = entry.changes ?? {};

    if (access.role === 'owner') {
      const projectedChanges: SharedAuditChangesDto = {};
      if (raw.description) projectedChanges.description = { ...raw.description };
      if (raw.occurredOn) projectedChanges.occurredOn = { ...raw.occurredOn };
      if (raw.totalAmountCents) projectedChanges.totalAmountCents = { ...raw.totalAmountCents };
      if (raw.splitRule) projectedChanges.splitRule = { ...raw.splitRule };
      if (raw.shares && raw.shares.length > 0) {
        projectedChanges.shares = raw.shares.map((s): AuditShareDiffDto => ({
          shareId: s.shareId,
          displayName: isAnonymizedPlaceholderEmail(s.displayName)
            ? ANONYMIZED_USER_LABEL
            : s.displayName,
          role: s.role,
          visibilityScope: s.visibilityScope,
          shareAmountCentsBefore: s.shareAmountCentsBefore,
          shareAmountCentsAfter: s.shareAmountCentsAfter,
          ...(s.sharePercentageBpsBefore !== undefined
            ? { sharePercentageBpsBefore: s.sharePercentageBpsBefore }
            : {}),
          ...(s.sharePercentageBpsAfter !== undefined
            ? { sharePercentageBpsAfter: s.sharePercentageBpsAfter }
            : {}),
          ...(s.statusBefore !== undefined ? { statusBefore: s.statusBefore } : {}),
          ...(s.statusAfter !== undefined ? { statusAfter: s.statusAfter } : {}),
        }));
      }
      if (raw.removedParticipant) {
        projectedChanges.removedParticipant = {
          shareId: raw.removedParticipant.shareId,
          displayName: isAnonymizedPlaceholderEmail(raw.removedParticipant.displayName)
            ? ANONYMIZED_USER_LABEL
            : raw.removedParticipant.displayName,
          shareAmountCentsBefore: raw.removedParticipant.shareAmountCentsBefore,
        };
      }
      if (raw.cancelled) {
        projectedChanges.cancelled = {
          before: raw.cancelled.before,
          after: raw.cancelled.after,
          ...(raw.cancelled.reason !== undefined ? { reason: raw.cancelled.reason } : {}),
        };
      }
      if (raw.ownerPrivate) {
        projectedChanges.ownerPrivate = { ...raw.ownerPrivate };
      }

      result.push({
        id: entry.id,
        action: entry.action,
        actorDisplayName: entry.actorName ?? 'Usuário removido',
        changes: projectedChanges,
        createdAt: entry.createdAt.toISOString(),
      });
      continue;
    }

    // Never expose PDF/import provenance to ANY non-owner participant (SEC-04 / Scenario 3).
    if (
      entry.action === 'imported_transaction_created' ||
      entry.action === 'imported_transaction_updated'
    ) {
      continue;
    }

    if (access.role === 'viewer' && access.visibilityScope === 'restricted') {
      // Restricted Viewer ONLY sees description, occurredOn, cancellation, and diffs strictly on their own shareId.
      // NEVER sees totalAmountCents, splitRule, ownerPrivate, removedParticipant, sharePercentageBps, or other participants.
      const projectedChanges: SharedAuditChangesDto = {};
      if (raw.description) {
        projectedChanges.description = { ...raw.description };
      }
      if (raw.occurredOn) {
        projectedChanges.occurredOn = { ...raw.occurredOn };
      }
      if (raw.shares && raw.shares.length > 0) {
        const ownShareDiff = raw.shares.find((s) => s.shareId === access.actorShare.id);
        if (ownShareDiff) {
          projectedChanges.shares = [
            {
              shareId: ownShareDiff.shareId,
              displayName: access.actorShare.participantName ?? 'Você',
              role: ownShareDiff.role,
              visibilityScope: ownShareDiff.visibilityScope,
              shareAmountCentsBefore: ownShareDiff.shareAmountCentsBefore,
              shareAmountCentsAfter: ownShareDiff.shareAmountCentsAfter,
              ...(ownShareDiff.statusBefore !== undefined
                ? { statusBefore: ownShareDiff.statusBefore }
                : {}),
              ...(ownShareDiff.statusAfter !== undefined
                ? { statusAfter: ownShareDiff.statusAfter }
                : {}),
            },
          ];
        }
      }
      if (raw.cancelled) {
        projectedChanges.cancelled = {
          before: raw.cancelled.before,
          after: raw.cancelled.after,
          ...(raw.cancelled.reason !== undefined ? { reason: raw.cancelled.reason } : {}),
        };
      }

      // Omit entries that have zero fields visible to this restricted Viewer so other participants are never leaked.
      if (Object.keys(projectedChanges).length === 0) {
        continue;
      }

      // Mask third-party Editor names from restricted Viewers (only show Owner, self, or generic label).
      let actorDisplayName = 'Participante autorizado';
      if (entry.actorUserId === null) {
        actorDisplayName = 'Usuário removido';
      } else if (entry.actorUserId === source.ownerUserId) {
        actorDisplayName = source.ownerName;
      } else if (entry.actorUserId === access.actorShare.participantUserId) {
        actorDisplayName = access.actorShare.participantName ?? 'Você';
      }

      // Never reveal 'participant_removed' action label to restricted Viewers (would imply other participants existed).
      const projectedAction: AuditAction =
        entry.action === 'participant_removed' ? 'shared_updated' : entry.action;

      result.push({
        id: entry.id,
        action: projectedAction,
        actorDisplayName,
        changes: projectedChanges,
        createdAt: entry.createdAt.toISOString(),
      });
      continue;
    }

    // Editor or Viewer (full): sees shared fields, totalAmountCents, splitRule, shares, removedParticipant, cancelled.
    // NEVER sees ownerPrivate or invitedEmail (anti-enumeration).
    const projectedChanges: SharedAuditChangesDto = {};
    if (raw.description) projectedChanges.description = { ...raw.description };
    if (raw.occurredOn) projectedChanges.occurredOn = { ...raw.occurredOn };
    if (raw.totalAmountCents) projectedChanges.totalAmountCents = { ...raw.totalAmountCents };
    if (raw.splitRule) projectedChanges.splitRule = { ...raw.splitRule };

    const isUnacceptedShareDiff = (s: NonNullable<StoredAuditChanges['shares']>[number]): boolean => {
      if (s.statusAfter === 'pending' || s.statusAfter === 'declined') return true;
      if (
        (s.statusAfter === 'removed' || s.statusAfter === undefined) &&
        (s.statusBefore === 'pending' || s.statusBefore === 'declined')
      ) {
        return true;
      }
      if (s.invitedEmail && s.displayName === s.invitedEmail) return true;
      return false;
    };

    if (raw.shares && raw.shares.length > 0) {
      projectedChanges.shares = raw.shares.map((s): AuditShareDiffDto => {
        const safeDisplayName = isUnacceptedShareDiff(s)
          ? 'Participante convidado'
          : s.displayName;
        return {
          shareId: s.shareId,
          displayName: safeDisplayName,
          role: s.role,
          visibilityScope: s.visibilityScope,
          shareAmountCentsBefore: s.shareAmountCentsBefore,
          shareAmountCentsAfter: s.shareAmountCentsAfter,
          ...(s.sharePercentageBpsBefore !== undefined
            ? { sharePercentageBpsBefore: s.sharePercentageBpsBefore }
            : {}),
          ...(s.sharePercentageBpsAfter !== undefined
            ? { sharePercentageBpsAfter: s.sharePercentageBpsAfter }
            : {}),
          ...(s.statusBefore !== undefined ? { statusBefore: s.statusBefore } : {}),
          ...(s.statusAfter !== undefined ? { statusAfter: s.statusAfter } : {}),
        };
      });
    }
    if (raw.removedParticipant) {
      const removedShareDiff = raw.shares?.find(
        (s) => s.shareId === raw.removedParticipant!.shareId,
      );
      const removedDisplayName =
        removedShareDiff && isUnacceptedShareDiff(removedShareDiff)
          ? 'Participante convidado'
          : raw.removedParticipant.displayName.includes('@')
            ? 'Participante convidado'
            : raw.removedParticipant.displayName;
      projectedChanges.removedParticipant = {
        shareId: raw.removedParticipant.shareId,
        displayName: removedDisplayName,
        shareAmountCentsBefore: raw.removedParticipant.shareAmountCentsBefore,
      };
    }
    if (raw.cancelled) {
      projectedChanges.cancelled = {
        before: raw.cancelled.before,
        after: raw.cancelled.after,
        ...(raw.cancelled.reason !== undefined ? { reason: raw.cancelled.reason } : {}),
      };
    }

    // Omit entries whose only changes were Owner-private fields.
    if (Object.keys(projectedChanges).length === 0) {
      continue;
    }

    result.push({
      id: entry.id,
      action: entry.action,
      actorDisplayName: entry.actorName ?? 'Usuário removido',
      changes: projectedChanges,
      createdAt: entry.createdAt.toISOString(),
    });
  }

  return result;
}
