import { desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { AuditEntry } from '../../domain/entities/auditEntry.js';
import type {
  AuditEntryRepository,
  ScrubAuditUserPiiInput,
} from '../../domain/repositories/auditEntryRepository.js';
import { anonymizeAuditChanges } from '../../domain/services/auditAnonymizer.js';
import { AuditEntryMapper } from '../mappers/auditEntryMapper.js';
import { auditEntries } from '../schema.js';

export class DrizzleAuditEntryRepository implements AuditEntryRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async append(entry: AuditEntry): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.insert(auditEntries).values(AuditEntryMapper.toPersistence(entry));
  }

  public async findByTransactionId(transactionId: string): Promise<AuditEntry[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(auditEntries)
      .where(eq(auditEntries.transactionId, transactionId))
      .orderBy(desc(auditEntries.createdAt), desc(auditEntries.id));

    return rows.map((row) => AuditEntryMapper.toDomain(row));
  }

  public async scrubUserPii(input: ScrubAuditUserPiiInput): Promise<void> {
    const db = this.unitOfWork.getExecutor();

    // Allow LGPD PII scrubbing inside audit_entries strictly within this transaction.
    await db.execute(sql`SET LOCAL bianchi.anonymizing_user = 'on'`);

    const uniqueCandidateIds = Array.from(new Set(input.candidateTransactionIds));
    const preservedAuditRows = await db
      .select({
        id: auditEntries.id,
        transactionId: auditEntries.transactionId,
        actorUserId: auditEntries.actorUserId,
        changes: auditEntries.changes,
      })
      .from(auditEntries)
      .where(
        uniqueCandidateIds.length > 0
          ? or(
              eq(auditEntries.actorUserId, input.userId),
              inArray(auditEntries.transactionId, uniqueCandidateIds),
            )
          : eq(auditEntries.actorUserId, input.userId),
      );

    const preservedOwnedSet = new Set(input.preservedOwnedTransactionIds);
    const targetNameLower = input.userName.trim().toLowerCase();

    for (const entry of preservedAuditRows) {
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
        await db
          .update(auditEntries)
          .set({
            actorUserId: entry.actorUserId === input.userId ? null : entry.actorUserId,
            changes: next,
          })
          .where(eq(auditEntries.id, entry.id));
      }
    }
  }
}
