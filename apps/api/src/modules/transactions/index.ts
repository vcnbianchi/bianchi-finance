export { Transaction } from './domain/entities/transaction.js';
export {
  PRESERVED_SHARED_TRANSACTIONS_DETACHED_EVENT,
  TRANSACTION_CATEGORY_UPDATED_EVENT,
  type PreservedSharedTransactionsDetachedEvent,
  type PreservedSharedTransactionsDetachedPayload,
  type TransactionCategoryUpdatedEvent,
  type TransactionCategoryUpdatedPayload,
} from './domain/events/transactionEvents.js';
export { mergePatchTransactionLinks } from './domain/services/transactionLinkPolicy.js';
export {
  TransactionAdjustmentQueryRegistry,
  TransactionDeletionGuardRegistry,
  type TransactionAdjustmentQueryProvider,
  type TransactionAdjustmentTotals,
  type TransactionDeletionGuardProvider,
} from './application/ports/transactionOutgoingPorts.js';
export type {
  CreateInstallmentTransactionItem,
  OwnedMonthlyTransactionInput,
  ReportingTransactionMetadata,
  SharedTransactionPatch,
  TransactionPort,
  TransactionQueryPort,
  TransactionSnapshot,
} from './application/ports/transactionPort.js';
export { TransactionsModule } from './infrastructure/transactions.module.js';
export {
  TRANSACTION_ADJUSTMENT_QUERY_REGISTRY,
  TRANSACTION_DELETION_GUARD_REGISTRY,
  TRANSACTION_PORT,
  TRANSACTION_QUERY_PORT,
} from './infrastructure/transactionsTokens.js';
export { transactions, type TransactionRecord } from './infrastructure/schema.js';
