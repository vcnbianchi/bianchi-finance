import { desc, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { AuditEntry } from '../../domain/entities/auditEntry.js';
import type { AuditEntryRepository } from '../../domain/repositories/auditEntryRepository.js';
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
}
