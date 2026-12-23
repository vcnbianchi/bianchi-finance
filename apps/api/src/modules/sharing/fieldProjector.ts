import type {
  InvitableParticipantRole,
  InvitationStatus,
  ParticipantRole,
  ShareInvitationDto,
  ShareableTransactionType,
  SharedParticipantSummaryDto,
  SharedTransactionFullParticipantViewDto,
  SharedTransactionOwnerViewDto,
  SharedTransactionRestrictedViewerDto,
  SharedTransactionViewDto,
  SplitRule,
  VisibilityScope,
} from '@bianchi-finance/shared';

export interface ShareRecordWithUser {
  id: string;
  transactionId: string;
  ownerUserId: string;
  participantUserId: string | null;
  participantName: string | null;
  invitedEmailNormalized: string;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  invitationStatus: InvitationStatus;
  shareAmountCents: number;
  sharePercentageBps: number | null;
  categoryId: string | null;
  privateNotes: string | null;
  createdAt: Date;
}

export interface SharedTransactionProjectionSource {
  id: string;
  ownerUserId: string;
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

/**
 * Central server-side Authorizer (ADR-0001 / SEC-04).
 * Returns null for users without an active accepted share (pending/declined/unrelated -> 404).
 */
export function authorizeSharedTransactionAccess(
  actorUserId: string,
  shares: readonly ShareRecordWithUser[],
): SharedTransactionAccess | null {
  const actorShare = shares.find(
    (share) =>
      share.participantUserId === actorUserId && share.invitationStatus === 'accepted',
  );

  if (!actorShare) {
    return null;
  }

  return {
    actorShare,
    role: actorShare.role,
    visibilityScope: actorShare.visibilityScope,
    canEditSharedFields: actorShare.role === 'owner' || actorShare.role === 'editor',
    canManageParticipants: actorShare.role === 'owner',
  };
}

function projectParticipantSummaries(
  shares: readonly ShareRecordWithUser[],
  viewerIsOwner: boolean,
): SharedParticipantSummaryDto[] {
  return shares.map((share) => {
    const isAccepted = share.invitationStatus === 'accepted';

    // Anti-enumeration (T-06 / Scenario 2): never reveal a pending/declined user's registered name.
    const displayName = isAccepted
      ? (share.participantName ?? share.invitedEmailNormalized)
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
      sharePercentageBps: share.sharePercentageBps,
    };

    if (viewerIsOwner) {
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
        sharePercentageBps: actorShare.sharePercentageBps,
        invitationStatus: actorShare.invitationStatus,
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
      createdAt: source.createdAt.toISOString(),
      updatedAt: source.updatedAt.toISOString(),
    };
    return ownerView;
  }

  if (role === 'viewer' && visibilityScope === 'restricted') {
    // Restricted Viewer sees strictly description, date, who shared, and their own share/private fields.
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
        invitationStatus: actorShare.invitationStatus,
        categoryId: actorShare.categoryId,
        privateNotes: actorShare.privateNotes,
      },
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
      sharePercentageBps: actorShare.sharePercentageBps,
      invitationStatus: actorShare.invitationStatus,
      categoryId: actorShare.categoryId,
      privateNotes: actorShare.privateNotes,
    },
    participants: projectParticipantSummaries(source.shares, false),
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
      myShareAmountCents: pendingShare.shareAmountCents,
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
    myShareAmountCents: pendingShare.shareAmountCents,
    totalAmountCents: source.amountCents,
    splitRule: source.splitRule,
    participants: projectParticipantSummaries(source.shares, false),
    createdAt: pendingShare.createdAt.toISOString(),
  };
}
