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
  calculateParticipantBalances,
  type RawParticipantBalance,
  type SettlementBalanceContribution,
  type ShareBalanceContribution,
} from './domain/services/participantBalanceCalculator.js';
export {
  computeAutomaticRemainingSplit,
  validateSplitShares,
} from './domain/services/splitPolicy.js';
export type {
  ConfirmedNonOwnerShareSummary,
  SharingQueryPort,
} from './application/ports/sharingQueryPort.js';
export { SharingModule } from './infrastructure/sharing.module.js';
export { SHARING_QUERY_PORT } from './infrastructure/sharingTokens.js';
export {
  settlements,
  transactionShares,
  type SettlementRecord,
  type TransactionShareRecord,
} from './infrastructure/schema.js';
