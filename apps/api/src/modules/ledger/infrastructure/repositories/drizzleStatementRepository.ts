import type { StatementStatus } from '@bianchi-finance/shared';
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { Statement } from '../../domain/entities/statement.js';
import type {
  StatementRawTotals,
  StatementRepository,
} from '../../domain/repositories/statementRepository.js';
import type { StatementCycleInfo } from '../../domain/services/statementCycle.js';
import { StatementMapper } from '../mappers/ledgerMappers.js';
import { expenseAdjustments, statements, transactions } from '../schema.js';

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
    if (ids.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(statements)
      .where(and(eq(statements.ownerUserId, ownerUserId), inArray(statements.id, [...ids])));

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

  public async getRawTotalsByIds(
    ownerUserId: string,
    statementIds?: readonly string[],
  ): Promise<Map<string, StatementRawTotals>> {
    if (statementIds && statementIds.length === 0) {
      return new Map();
    }

    const db = this.unitOfWork.getExecutor();
    const stmtConditions: SQL[] = [eq(statements.ownerUserId, ownerUserId)];
    if (statementIds) {
      stmtConditions.push(inArray(statements.id, [...statementIds]));
    }

    const stmtRows = await db
      .select({
        id: statements.id,
        closingDate: statements.closingDate,
        status: statements.status,
      })
      .from(statements)
      .where(and(...stmtConditions));

    if (stmtRows.length === 0) {
      return new Map();
    }

    const targetIds = stmtRows.map((s) => s.id);

    const [txAggRows, refundAggRows] = await Promise.all([
      db
        .select({
          statementId: transactions.statementId,
          totalExpensesCents: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
          paidAmountCents: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.ownerUserId, ownerUserId),
            isNull(transactions.cancelledAt),
            inArray(transactions.statementId, targetIds),
          ),
        )
        .groupBy(transactions.statementId),
      db
        .select({
          statementId: expenseAdjustments.statementId,
          refundCreditsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}), 0)`,
        })
        .from(expenseAdjustments)
        .innerJoin(transactions, eq(expenseAdjustments.originalTransactionId, transactions.id))
        .where(
          and(
            eq(expenseAdjustments.ownerUserId, ownerUserId),
            eq(expenseAdjustments.kind, 'refund'),
            isNull(transactions.cancelledAt),
            inArray(expenseAdjustments.statementId, targetIds),
          ),
        )
        .groupBy(expenseAdjustments.statementId),
    ]);

    const txByStmtId = new Map<string, { expenses: number; paid: number }>();
    for (const row of txAggRows) {
      if (row.statementId) {
        txByStmtId.set(row.statementId, {
          expenses: Number(row.totalExpensesCents),
          paid: Number(row.paidAmountCents),
        });
      }
    }

    const refundByStmtId = new Map<string, number>();
    for (const row of refundAggRows) {
      if (row.statementId) {
        refundByStmtId.set(row.statementId, Number(row.refundCreditsCents));
      }
    }

    const result = new Map<string, StatementRawTotals>();
    for (const stmt of stmtRows) {
      const txTotals = txByStmtId.get(stmt.id);
      result.set(stmt.id, {
        statementId: stmt.id,
        closingDate: stmt.closingDate,
        storedStatus: stmt.status as StatementStatus,
        totalExpensesCents: txTotals?.expenses ?? 0,
        paidAmountCents: txTotals?.paid ?? 0,
        refundCreditsCents: refundByStmtId.get(stmt.id) ?? 0,
      });
    }

    return result;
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
