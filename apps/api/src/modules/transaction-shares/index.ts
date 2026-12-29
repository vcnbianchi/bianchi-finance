export {
  ParticipantRemovalGuardRegistry,
  type ParticipantRemovalGuardProvider,
} from './application/ports/participantRemovalGuardPort.js';
export type {
  ConfirmedNonOwnerShareSummary,
  TransactionSharePort,
  TransactionShareRelationSnapshot,
} from './application/ports/transactionSharePort.js';
export {
  authorizeSharedTransactionAccess,
  projectAuditEntries,
  projectShareInvitation,
  projectSharedTransaction,
  type AuditEntryProjectionSource,
  type ShareRecordWithUser,
  type SharedTransactionAccess,
  type SharedTransactionProjectionSource,
} from './domain/services/fieldProjector.js';
export {
  computeAutomaticRemainingSplit,
  validateSplitShares,
} from './domain/services/splitPolicy.js';
export {
  FULL_PERCENTAGE_BPS,
  MAX_PERCENTAGE_BPS,
  MIN_PERCENTAGE_BPS,
  PercentageBps,
} from './domain/value-objects/percentageBps.js';
export {
  SplitAllocation,
  type SplitAllocationItem,
} from './domain/value-objects/splitAllocation.js';
export {
  transactionShares,
  type TransactionShareRecord,
} from './infrastructure/schema.js';
export { TransactionSharesModule } from './infrastructure/transactionShares.module.js';
export {
  PARTICIPANT_REMOVAL_GUARD_REGISTRY,
  TRANSACTION_SHARE_PORT,
} from './infrastructure/transactionSharesTokens.js';
