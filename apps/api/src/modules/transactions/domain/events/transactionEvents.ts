import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const TRANSACTION_CATEGORY_UPDATED_EVENT = 'transactions.category_updated' as const;
export const PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT =
  'transactions.preserved_shared_detached' as const;

export interface TransactionCategoryUpdatedPayload {
  ownerUserId: string;
  transactionId: string;
  categoryId: string | null;
}

export type TransactionCategoryUpdatedEvent = DomainEvent<
  typeof TRANSACTION_CATEGORY_UPDATED_EVENT,
  TransactionCategoryUpdatedPayload
>;

export interface PreservedSharedTransactionsDetachedPayload {
  ownerUserId: string;
  transactionIds: readonly string[];
}

export type PreservedSharedTransactionsDetachedEvent = DomainEvent<
  typeof PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
  PreservedSharedTransactionsDetachedPayload
>;
