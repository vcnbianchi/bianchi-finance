import type { AuditAction } from '@bianchi-finance/shared';
import type {
  AuditEntityType,
  AuditEntry,
  StoredAuditChanges,
} from '../../domain/entities/auditEntry.js';
import type { ScrubAuditUserPiiInput } from '../../domain/repositories/auditEntryRepository.js';

export interface RecordAuditEntryInput {
  entityType: AuditEntityType;
  entityId: string;
  transactionId?: string | null;
  actorUserId: string;
  action: AuditAction;
  changes: StoredAuditChanges;
}

export interface AuditLogPort {
  record(input: RecordAuditEntryInput): Promise<void>;
  findByTransactionId(transactionId: string): Promise<AuditEntry[]>;
  scrubUserPii(input: ScrubAuditUserPiiInput): Promise<void>;
}
