import type { AuditAction } from '@bianchi-finance/shared';
import { AuditEntry, type AuditEntityType } from '../../domain/entities/auditEntry.js';
import type { AuditEntryRecord } from '../schema.js';

export class AuditEntryMapper {
  public static toDomain(row: AuditEntryRecord): AuditEntry {
    return AuditEntry.reconstitute({
      id: row.id,
      entityType: row.entityType as AuditEntityType,
      entityId: row.entityId,
      transactionId: row.transactionId,
      actorUserId: row.actorUserId,
      action: row.action as AuditAction,
      changes: row.changes,
      createdAt: row.createdAt,
    });
  }

  public static toPersistence(entry: AuditEntry) {
    return {
      entityType: entry.entityType,
      entityId: entry.entityId,
      transactionId: entry.transactionId,
      actorUserId: entry.actorUserId,
      action: entry.action,
      changes: entry.changes,
    };
  }
}
