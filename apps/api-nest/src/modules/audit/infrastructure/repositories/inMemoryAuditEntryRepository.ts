import { randomUUID } from 'node:crypto';
import { AuditEntry } from '../../domain/entities/auditEntry.js';
import type { AuditEntryRepository } from '../../domain/repositories/auditEntryRepository.js';

export class InMemoryAuditEntryRepository implements AuditEntryRepository {
  private readonly entries: AuditEntry[] = [];

  public async append(entry: AuditEntry): Promise<void> {
    this.entries.push(
      AuditEntry.reconstitute({
        id: entry.id ?? randomUUID(),
        entityType: entry.entityType,
        entityId: entry.entityId,
        transactionId: entry.transactionId,
        actorUserId: entry.actorUserId,
        action: entry.action,
        changes: entry.changes,
        createdAt: entry.createdAt ?? new Date(),
      }),
    );
  }

  public async findByTransactionId(transactionId: string): Promise<AuditEntry[]> {
    return this.entries
      .filter((entry) => entry.transactionId === transactionId)
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  }

  public listAll(): AuditEntry[] {
    return [...this.entries];
  }
}
