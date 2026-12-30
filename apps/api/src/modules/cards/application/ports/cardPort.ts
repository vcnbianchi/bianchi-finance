import type { CardBrand } from '@bianchi-finance/shared';
import type { BillingCycle } from '../../domain/value-objects/billingCycle.js';

export interface CardSummary {
  id: string;
  ownerUserId: string;
  name: string;
  brand: CardBrand;
  closingDay: number;
  dueDay: number;
  billingCycle: BillingCycle;
  currencyCode: string;
  archivedAt: Date | null;
}

/**
 * Public port exposed by Cards for Statements, Transactions, InstallmentPurchases, and ImportBatches.
 */
export interface CardPort {
  assertOwned(cardId: string, ownerUserId: string): Promise<CardSummary>;
  findAllByOwner(ownerUserId: string): Promise<CardSummary[]>;
}
