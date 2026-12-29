import type { ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const EXPENSE_ADJUSTMENT_RECORDED_EVENT = 'expense-adjustments.recorded' as const;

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
