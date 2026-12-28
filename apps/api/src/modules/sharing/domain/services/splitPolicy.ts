import {
  ANONYMIZED_USER_LABEL,
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  isAnonymizedPlaceholderEmail,
  validateExactSplitSum,
  type InvitationStatus,
  type ParticipantRole,
  type SplitRule,
} from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export interface SplitValidationItem {
  shareAmountCents: number;
  sharePercentageBps: number | null;
}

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
): void {
  if (shares.length < 2) {
    throw new ValidationError(
      'Uma transação compartilhada deve possuir ao menos dois participantes (incluindo o proprietário).',
      'INSUFFICIENT_PARTICIPANTS',
    );
  }

  const amounts = shares.map((s) => s.shareAmountCents);
  if (!validateExactSplitSum(totalAmountCents, amounts)) {
    throw new ValidationError(
      'A soma das cotas em centavos deve ser exatamente igual ao valor total da transação.',
      'INVALID_SPLIT_SUM',
    );
  }

  if (splitRule === 'equal') {
    const base = Math.floor(totalAmountCents / shares.length);
    if (amounts.some((amount) => amount < base)) {
      throw new ValidationError(
        'Na divisão igualitária, cada participante deve receber ao menos o valor base em centavos, distribuindo apenas a sobra.',
        'INVALID_EQUAL_SPLIT',
      );
    }
    return;
  }

  if (splitRule === 'percentage') {
    let bpsSum = 0;
    for (const share of shares) {
      if (
        share.sharePercentageBps === null ||
        !Number.isInteger(share.sharePercentageBps) ||
        share.sharePercentageBps < 1 ||
        share.sharePercentageBps > 9999
      ) {
        throw new ValidationError(
          'Na divisão percentual, informe percentuais válidos entre 0,01% e 99,99% para todos os participantes.',
          'INVALID_PERCENTAGE_SPLIT',
        );
      }
      bpsSum += share.sharePercentageBps;
    }

    if (bpsSum !== 10000) {
      throw new ValidationError(
        'Os percentuais da divisão devem somar exatamente 100,00%.',
        'INVALID_PERCENTAGE_SUM',
      );
    }

    const baseFloors = shares.map((s) =>
      Math.floor((totalAmountCents * s.sharePercentageBps!) / 10000),
    );
    const maxRemainder = totalAmountCents - baseFloors.reduce((a, b) => a + b, 0);
    for (let i = 0; i < shares.length; i += 1) {
      const floorCents = baseFloors[i]!;
      const actualCents = shares[i]!.shareAmountCents;
      if (actualCents < floorCents || actualCents > floorCents + maxRemainder) {
        throw new ValidationError(
          'Os valores em centavos não correspondem aos percentuais informados.',
          'PERCENTAGE_AMOUNT_MISMATCH',
        );
      }
    }
  }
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
    const scaledBps = rawWeights.map((w) => Math.max(1, Math.floor((w * 10000) / weightSum)));
    const bpsDiff = 10000 - scaledBps.reduce((acc, b) => acc + b, 0);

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
