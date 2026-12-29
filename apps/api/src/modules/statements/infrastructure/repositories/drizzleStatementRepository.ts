import type { StatementStatus } from '@bianchi-finance/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { StatementCycleInfo } from '../../../cards/index.js';
import type { Statement } from '../../domain/entities/statement.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import { StatementMapper } from '../mappers/statementMapper.js';
import { statements } from '../schema.js';

export class DrizzleStatementRepository implements StatementRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<Statement | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(statements)
      .where(and(eq(statements.id, id), eq(statements.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? StatementMapper.toDomain(row) : null;
  }

  public async findByCardAndOwner(creditCardId: string, ownerUserId: string): Promise<Statement[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(statements)
      .where(
        and(eq(statements.creditCardId, creditCardId), eq(statements.ownerUserId, ownerUserId)),
      )
      .orderBy(desc(statements.referenceYear), desc(statements.referenceMonth));

    return rows.map((row) => StatementMapper.toDomain(row));
  }

  public async findByOwnerAndPeriod(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<Statement[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(statements)
      .where(
        and(
          eq(statements.ownerUserId, ownerUserId),
          eq(statements.referenceYear, referenceYear),
          eq(statements.referenceMonth, referenceMonth),
        ),
      );

    return rows.map((row) => StatementMapper.toDomain(row));
  }

  public async findByIdsAndOwner(
    ids: readonly string[],
    ownerUserId: string,
  ): Promise<Statement[]> {
    const unique = Array.from(new Set(ids));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(statements)
      .where(and(eq(statements.ownerUserId, ownerUserId), inArray(statements.id, unique)));

    return rows.map((row) => StatementMapper.toDomain(row));
  }

  public async findByIds(ids: readonly string[]): Promise<Statement[]> {
    const unique = Array.from(new Set(ids));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db.select().from(statements).where(inArray(statements.id, unique));
    return rows.map((row) => StatementMapper.toDomain(row));
  }

  public async ensureForCycles(
    creditCardId: string,
    ownerUserId: string,
    cycles: readonly StatementCycleInfo[],
  ): Promise<Statement[]> {
    if (cycles.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    await db
      .insert(statements)
      .values(
        cycles.map((cycle) => ({
          creditCardId,
          ownerUserId,
          referenceYear: cycle.referenceYear,
          referenceMonth: cycle.referenceMonth,
          closingDate: cycle.closingDate,
          dueDate: cycle.dueDate,
          status: 'open',
        })),
      )
      .onConflictDoNothing({
        target: [statements.creditCardId, statements.referenceYear, statements.referenceMonth],
      });

    const periodFilters = cycles.map((cycle) =>
      and(
        eq(statements.referenceYear, cycle.referenceYear),
        eq(statements.referenceMonth, cycle.referenceMonth),
      ),
    );

    const rows = await db
      .select()
      .from(statements)
      .where(
        and(
          eq(statements.creditCardId, creditCardId),
          eq(statements.ownerUserId, ownerUserId),
          or(...periodFilters),
        ),
      );

    const rowByKey = new Map(
      rows.map((r) => [`${r.referenceYear}-${r.referenceMonth}`, StatementMapper.toDomain(r)]),
    );

    return cycles.map((cycle) => {
      const matched = rowByKey.get(`${cycle.referenceYear}-${cycle.referenceMonth}`);
      if (!matched) {
        throw new Error('Failed to resolve ensured statement row');
      }
      return matched;
    });
  }

  public async updateStatusBulk(
    ownerUserId: string,
    statementIds: readonly string[],
    status: StatementStatus,
  ): Promise<void> {
    if (statementIds.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .update(statements)
      .set({ status })
      .where(
        and(eq(statements.ownerUserId, ownerUserId), inArray(statements.id, [...statementIds])),
      );
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(statements).where(eq(statements.ownerUserId, ownerUserId));
  }
}
