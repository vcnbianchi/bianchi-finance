import {
  DEFAULT_CURRENCY_CODE,
  safeAddCents,
  safeSubtractCents,
  type ShareableTransactionType,
} from '@bianchi-finance/shared';

export interface ShareBalanceContribution {
  ownerUserId: string;
  participantUserId: string;
  transactionType: ShareableTransactionType;
  confirmedShareAmountCents: number;
  refundedShareAmountCents: number;
  currencyCode?: string;
}

export interface SettlementBalanceContribution {
  payerUserId: string;
  receiverUserId: string;
  amountCents: number;
  currencyCode?: string;
}

export interface RawParticipantBalance {
  counterpartyUserId: string;
  currencyCode: string;
  netBalanceCents: number;
}

/**
 * Pure TypeScript calculation of net participant balances between users, replacing
 * PostgreSQL SQL VIEW `v_participant_balances` (ADR-0006).
 *
 * Groups balances per `(counterpartyUserId, currencyCode)` so distinct currencies are never
 * implicitly summed together, and uses safe integer arithmetic throughout.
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
  const balanceByKey = new Map<string, { counterpartyUserId: string; currencyCode: string; netBalanceCents: number }>();

  const addDelta = (counterpartyId: string, currencyCode: string, delta: number) => {
    if (delta === 0) return;
    const key = `${counterpartyId}|${currencyCode}`;
    const existing = balanceByKey.get(key);
    if (existing) {
      existing.netBalanceCents = safeAddCents(existing.netBalanceCents, delta);
    } else {
      balanceByKey.set(key, {
        counterpartyUserId: counterpartyId,
        currencyCode,
        netBalanceCents: delta,
      });
    }
  };

  for (const share of shareContributions) {
    const currencyCode = share.currencyCode ?? DEFAULT_CURRENCY_CODE;
    const netExpenseShare = Math.max(
      0,
      safeSubtractCents(share.confirmedShareAmountCents, share.refundedShareAmountCents),
    );
    if (share.ownerUserId === actorUserId) {
      const delta = share.transactionType === 'expense' ? netExpenseShare : -share.confirmedShareAmountCents;
      addDelta(share.participantUserId, currencyCode, delta);
    } else if (share.participantUserId === actorUserId) {
      const delta = share.transactionType === 'expense' ? -netExpenseShare : share.confirmedShareAmountCents;
      addDelta(share.ownerUserId, currencyCode, delta);
    }
  }

  for (const settlement of settlementContributions) {
    const currencyCode = settlement.currencyCode ?? DEFAULT_CURRENCY_CODE;
    if (settlement.payerUserId === actorUserId) {
      addDelta(settlement.receiverUserId, currencyCode, settlement.amountCents);
    } else if (settlement.receiverUserId === actorUserId) {
      addDelta(settlement.payerUserId, currencyCode, -settlement.amountCents);
    }
  }

  const results: RawParticipantBalance[] = [];
  for (const entry of balanceByKey.values()) {
    if (entry.netBalanceCents !== 0) {
      results.push(entry);
    }
  }

  results.sort((a, b) => Math.abs(b.netBalanceCents) - Math.abs(a.netBalanceCents));
  return results;
}
