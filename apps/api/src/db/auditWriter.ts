import type { AuditAction } from '@bianchi-finance/shared';
import type { DbExecutor } from './client.js';
import { auditEntries, type StoredAuditChanges } from './schema.js';

export interface RecordAuditEntryInput {
  entityType: 'transaction' | 'import_batch';
  entityId: string;
  transactionId?: string | null;
  actorUserId: string;
  action: AuditAction;
  changes: StoredAuditChanges;
}

/**
 * Append-only audit entry writer shared across modules inside their SQL transactions (CA-04, DP-01, DP-02).
 * Never updates or deletes entries (immutability is also enforced by PostgreSQL trigger).
 */
export async function recordAuditEntry(
  tx: DbExecutor,
  input: RecordAuditEntryInput,
): Promise<void> {
  await tx.insert(auditEntries).values({
    entityType: input.entityType,
    entityId: input.entityId,
    transactionId: input.transactionId ?? null,
    actorUserId: input.actorUserId,
    action: input.action,
    changes: input.changes,
  });
}
