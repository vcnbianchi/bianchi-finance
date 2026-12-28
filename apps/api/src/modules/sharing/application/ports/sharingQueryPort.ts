import type { ParticipantBalanceDto } from '@bianchi-finance/shared';

/**
 * Public read-only query port exposed by Sharing so Reporting (Fatia 5) can compute
 * Effective Amounts in TypeScript without importing Sharing internals or Drizzle schemas (ADR-0005 / ADR-0006).
 */
export interface ConfirmedNonOwnerShareSummary {
  transactionId: string;
  ownerUserId: string | null;
  participantUserId: string;
  confirmedShareAmountCents: number;
  refundedShareAmountCents: number;
  categoryId: string | null;
}

export interface SharingQueryPort {
  /**
   * Returns confirmed non-owner shares on the given owner transactions so Reporting can
   * subtract non-owner confirmed shares from the Owner's net transaction amount.
   */
  findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<ConfirmedNonOwnerShareSummary[]>;

  /**
   * Returns all confirmed non-owner shares where `participantUserId === userId` so Reporting
   * can include the user's accepted guest shares in their personal dashboard and category charts.
   */
  findConfirmedGuestSharesForUser(userId: string): Promise<ConfirmedNonOwnerShareSummary[]>;

  /**
   * Returns net participant balances between the user and counterparties (ADR-0006).
   */
  listParticipantBalances(userId: string): Promise<ParticipantBalanceDto[]>;
}
