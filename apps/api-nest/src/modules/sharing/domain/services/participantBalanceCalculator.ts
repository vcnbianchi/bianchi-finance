import type { ShareableTransactionType } from '@bianchi-finance/shared';

export interface ShareBalanceContribution {
  ownerUserId: string;
  participantUserId: string;
  transactionType: ShareableTransactionType;
  confirmedShareAmountCents: number;
  refundedShareAmountCents: number;
}

export interface SettlementBalanceContribution {
  payerUserId: string;
  receiverUserId: string;
  amountCents: number;
}

export interface RawParticipantBalance {
  counterpartyUserId: string;
  netBalanceCents: number;
}

/**
 * Pure TypeScript calculation of net participant balances between users, replacing
 * PostgreSQL SQL VIEW `v_participant_balances` (ADR-0006).
 *
 * Sign convention (from actorUserId's perspective):
 * - Positive (> 0): counterparty owes actorUserId (receivable)
 * - Negative (< 0): actorUserId owes counterparty (payable)
 */
export function calculateParticipantBalances(
  actorUserId: string,
  shareContributions: readonly ShareBalanceContribution[],
  settlementContributions: readonly SettlementBalanceContribution[],
): RawParticipantBalance[] {
  const balanceByCounterparty = new Map<string, number>();

  const addDelta = (counterpartyId: string, delta: number) => {
    if (delta === 0) return;
    balanceByCounterparty.set(
      counterpartyId,
      (balanceByCounterparty.get(counterpartyId) ?? 0) + delta,
    );
  };

  for (const share of shareContributions) {
    const netExpenseShare = Math.max(
      0,
      share.confirmedShareAmountCents - share.refundedShareAmountCents,
    );
    if (share.ownerUserId === actorUserId) {
      const delta =
        share.transactionType === 'expense'
          ? netExpenseShare
          : -share.confirmedShareAmountCents;
      addDelta(share.participantUserId, delta);
    } else if (share.participantUserId === actorUserId) {
      const delta =
        share.transactionType === 'expense'
          ? -netExpenseShare
          : share.confirmedShareAmountCents;
      addDelta(share.ownerUserId, delta);
    }
  }

  for (const settlement of settlementContributions) {
    if (settlement.payerUserId === actorUserId) {
      addDelta(settlement.receiverUserId, settlement.amountCents);
    } else if (settlement.receiverUserId === actorUserId) {
      addDelta(settlement.payerUserId, -settlement.amountCents);
    }
  }

  const results: RawParticipantBalance[] = [];
  for (const [counterpartyUserId, netBalanceCents] of balanceByCounterparty.entries()) {
    if (netBalanceCents !== 0) {
      results.push({ counterpartyUserId, netBalanceCents });
    }
  }

  results.sort((a, b) => Math.abs(b.netBalanceCents) - Math.abs(a.netBalanceCents));
  return results;
}
