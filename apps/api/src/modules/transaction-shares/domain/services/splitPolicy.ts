import {
  ANONYMIZED_USER_LABEL,
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  isAnonymizedPlaceholderEmail,
  type InvitationStatus,
  type ParticipantRole,
  type SplitRule,
} from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { FULL_PERCENTAGE_BPS } from '../value-objects/percentageBps.js';
import { SplitAllocation, type SplitAllocationItem } from '../value-objects/splitAllocation.js';

export type SplitValidationItem = SplitAllocationItem;

export interface RemainingShareInput {
  id: string;
  role: ParticipantRole;
  shareAmountCents: number;
  sharePercentageBps: number | null;
}

export function getAuditShareDisplayName(share: {
  participantUserId?: string | null;
  invitationStatus: InvitationStatus;
  participantName: string | null;
  invitedEmailNormalized: string;
}): string {
  if (
    share.participantUserId === null &&
    isAnonymizedPlaceholderEmail(share.invitedEmailNormalized)
  ) {
    return ANONYMIZED_USER_LABEL;
  }
  if (
    share.invitationStatus === 'accepted' ||
    share.invitationStatus === 'pending_reconfirmation'
  ) {
    return share.participantName ?? ANONYMIZED_USER_LABEL;
  }
  return share.invitedEmailNormalized;
}

export function validateSplitShares(
  totalAmountCents: number,
  splitRule: SplitRule,
  shares: readonly SplitValidationItem[],
): SplitAllocation {
  return SplitAllocation.create(totalAmountCents, splitRule, shares);
}

export function computeAutomaticRemainingSplit(
  totalAmountCents: number,
  splitRule: SplitRule,
  removedShare: RemainingShareInput,
  remainingShares: readonly RemainingShareInput[],
): Array<{ shareId: string; shareAmountCents: number; sharePercentageBps: number | null }> {
  if (remainingShares.length === 1) {
    return [
      {
        shareId: remainingShares[0]!.id,
        shareAmountCents: totalAmountCents,
        sharePercentageBps: null,
      },
    ];
  }

  const ownerIndex = Math.max(
    0,
    remainingShares.findIndex((s) => s.role === 'owner'),
  );

  if (splitRule === 'equal') {
    if (totalAmountCents < remainingShares.length) {
      throw new ValidationError(
        'O valor total é pequeno demais para redistribuir automaticamente entre os participantes restantes.',
        'SPLIT_REDISTRIBUTION_TOO_SMALL',
      );
    }
    const amounts = calculateEqualSplitCents(totalAmountCents, remainingShares.length, ownerIndex);
    return remainingShares.map((s, idx) => ({
      shareId: s.id,
      shareAmountCents: amounts[idx]!,
      sharePercentageBps: null,
    }));
  }

  if (splitRule === 'percentage') {
    const rawWeights = remainingShares.map((s) => Math.max(1, s.sharePercentageBps ?? 1));
    const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);
    const scaledBps = rawWeights.map((w) =>
      Math.max(1, Math.floor((w * FULL_PERCENTAGE_BPS) / weightSum)),
    );
    const bpsDiff = FULL_PERCENTAGE_BPS - scaledBps.reduce((acc, b) => acc + b, 0);

    if (bpsDiff > 0) {
      scaledBps[ownerIndex] = scaledBps[ownerIndex]! + bpsDiff;
    } else if (bpsDiff < 0) {
      let toRemove = -bpsDiff;
      for (let i = 0; i < scaledBps.length && toRemove > 0; i += 1) {
        const available = scaledBps[i]! - 1;
        if (available > 0) {
          const take = Math.min(available, toRemove);
          scaledBps[i] = scaledBps[i]! - take;
          toRemove -= take;
        }
      }
    }

    try {
      const amounts = calculatePercentageSplitCents(totalAmountCents, scaledBps, ownerIndex);
      return remainingShares.map((s, idx) => ({
        shareId: s.id,
        shareAmountCents: amounts[idx]!,
        sharePercentageBps: scaledBps[idx]!,
      }));
    } catch {
      throw new ValidationError(
        'Não foi possível recalcular os percentuais automaticamente sem gerar cota zerada. Informe a nova divisão manualmente.',
        'PERCENTAGE_REDISTRIBUTION_FAILED',
      );
    }
  }

  return remainingShares.map((s, idx) => ({
    shareId: s.id,
    shareAmountCents:
      idx === ownerIndex ? s.shareAmountCents + removedShare.shareAmountCents : s.shareAmountCents,
    sharePercentageBps: null,
  }));
}
