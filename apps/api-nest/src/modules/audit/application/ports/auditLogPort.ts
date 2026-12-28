import type { AuditAction } from '@bianchi-finance/shared';
import type { AuditEntityType, StoredAuditChanges } from '../../domain/entities/auditEntry.js';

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
}
