export { ExpenseAdjustment } from './domain/entities/expenseAdjustment.js';
export {
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  type ExpenseAdjustmentRecordedEvent,
  type ExpenseAdjustmentRecordedPayload,
} from './domain/events/expenseAdjustmentEvents.js';
export { ExpenseAdjustmentsModule } from './infrastructure/expenseAdjustments.module.js';
export {
  expenseAdjustments,
  type ExpenseAdjustmentRecord,
} from './infrastructure/schema.js';
