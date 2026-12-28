import type { ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const EXPENSE_ADJUSTMENT_RECORDED_EVENT = 'ledger.expense_adjustment_recorded' as const;
export const LEDGER_CATEGORY_DELETED_EVENT = 'ledger.category_deleted' as const;
export const LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT =
  'ledger.transaction_category_updated' as const;

export interface ExpenseAdjustmentRecordedPayload {
  actorUserId: string;
  transactionId: string;
  isSharedTransaction: boolean;
  kind: ExpenseAdjustmentKind;
  amountCents: number;
  grossAmountCents: number;
  existingRefundsCents: number;
  existingReimbursementsCents: number;
}

export type ExpenseAdjustmentRecordedEvent = DomainEvent<
  typeof EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  ExpenseAdjustmentRecordedPayload
>;

export interface LedgerCategoryDeletedPayload {
  ownerUserId: string;
  deletedCategoryId: string;
  replacementCategoryId: string | null;
}

export type LedgerCategoryDeletedEvent = DomainEvent<
  typeof LEDGER_CATEGORY_DELETED_EVENT,
  LedgerCategoryDeletedPayload
>;

export interface LedgerTransactionCategoryUpdatedPayload {
  ownerUserId: string;
  transactionId: string;
  categoryId: string | null;
}

export type LedgerTransactionCategoryUpdatedEvent = DomainEvent<
  typeof LEDGER_TRANSACTION_CATEGORY_UPDATED_EVENT,
  LedgerTransactionCategoryUpdatedPayload
>;
