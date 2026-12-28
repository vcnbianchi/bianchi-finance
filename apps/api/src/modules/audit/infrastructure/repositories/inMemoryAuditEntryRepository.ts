import { randomUUID } from 'node:crypto';
import { AuditEntry } from '../../domain/entities/auditEntry.js';
import type {
  AuditEntryRepository,
  ScrubAuditUserPiiInput,
} from '../../domain/repositories/auditEntryRepository.js';
import { anonymizeAuditChanges } from '../../domain/services/auditAnonymizer.js';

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

  public async scrubUserPii(input: ScrubAuditUserPiiInput): Promise<void> {
    const candidateSet = new Set(input.candidateTransactionIds);
    const preservedOwnedSet = new Set(input.preservedOwnedTransactionIds);
    const targetNameLower = input.userName.trim().toLowerCase();

    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      const matches =
        entry.actorUserId === input.userId ||
        (entry.transactionId !== null && candidateSet.has(entry.transactionId));
      if (!matches) continue;

      const stripOwnerPrivate =
        entry.transactionId !== null && preservedOwnedSet.has(entry.transactionId);
      const { changed, next } = anonymizeAuditChanges(
        entry.changes,
        input.userId,
        targetNameLower,
        input.emailNormalized,
        stripOwnerPrivate,
      );
      if (changed || entry.actorUserId === input.userId) {
        this.entries[i] = AuditEntry.reconstitute({
          id: entry.id ?? randomUUID(),
          entityType: entry.entityType,
          entityId: entry.entityId,
          transactionId: entry.transactionId,
          actorUserId: entry.actorUserId === input.userId ? null : entry.actorUserId,
          action: entry.action,
          changes: next,
          createdAt: entry.createdAt ?? new Date(),
        });
      }
    }
  }

  public listAll(): AuditEntry[] {
    return [...this.entries];
  }
}
