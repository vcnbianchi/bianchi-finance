import type { ParticipantBalanceDto } from '@bianchi-finance/shared';

/**
 * Public read-only query port exposed by Settlements so BFF Dashboard can read
 * net participant balances without touching Drizzle schemas or internal repositories (ADR-0007).
 */
export interface SettlementQueryPort {
  listParticipantBalances(userId: string): Promise<ParticipantBalanceDto[]>;
}
