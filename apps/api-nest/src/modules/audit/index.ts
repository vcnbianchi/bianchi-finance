export {
  AuditEntry,
  type AuditEntityType,
  type AuditEntryProps,
  type StoredAuditChanges,
  type StoredAuditShareDiff,
} from './domain/entities/auditEntry.js';
export type {
  AuditEntryRepository,
  ScrubAuditUserPiiInput,
} from './domain/repositories/auditEntryRepository.js';
export type { AuditLogPort, RecordAuditEntryInput } from './application/ports/auditLogPort.js';
export { RecordAuditEntryUseCase } from './application/use-cases/recordAuditEntryUseCase.js';
export {
  AuditModule,
  AUDIT_ENTRY_REPOSITORY,
  AUDIT_LOG_PORT,
} from './infrastructure/audit.module.js';
export { auditEntries, type AuditEntryRecord } from './infrastructure/schema.js';
