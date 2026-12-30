import { and, desc, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import type { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import type {
  AdjustmentTotals,
  ExpenseAdjustmentRepository,
} from '../../domain/repositories/expenseAdjustmentRepository.js';
import { ExpenseAdjustmentMapper } from '../mappers/expenseAdjustmentMapper.js';
import { expenseAdjustments } from '../schema.js';

export class DrizzleExpenseAdjustmentRepository implements ExpenseAdjustmentRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByTransactionIdAndOwner(transactionId: string, ownerUserId: string): Promise<ExpenseAdjustment[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.originalTransactionId, transactionId),
          eq(expenseAdjustments.ownerUserId, ownerUserId),
        ),
      )
      .orderBy(desc(expenseAdjustments.occurredOn), desc(expenseAdjustments.createdAt));

    return rows.map((row) => ExpenseAdjustmentMapper.toDomain(row));
  }

  public async getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, AdjustmentTotals>> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return new Map();
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({
        originalTransactionId: expenseAdjustments.originalTransactionId,
        refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
        reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(
        and(eq(expenseAdjustments.ownerUserId, ownerUserId), inArray(expenseAdjustments.originalTransactionId, unique)),
      )
      .groupBy(expenseAdjustments.originalTransactionId);

    const map = new Map<string, AdjustmentTotals>();
    for (const row of rows) {
      map.set(row.originalTransactionId, {
        refundedCents: parseDbSafeIntCents(row.refunded),
        reimbursedCents: parseDbSafeIntCents(row.reimbursed),
      });
    }
    return map;
  }

  public async getTotalsByTransactionId(transactionId: string): Promise<AdjustmentTotals> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({
        refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
        reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(eq(expenseAdjustments.originalTransactionId, transactionId));

    return {
      refundedCents: parseDbSafeIntCents(row?.refunded),
      reimbursedCents: parseDbSafeIntCents(row?.reimbursed),
    };
  }

  public async findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({ statementId: expenseAdjustments.statementId })
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.ownerUserId, ownerUserId),
          inArray(expenseAdjustments.originalTransactionId, unique),
          isNotNull(expenseAdjustments.statementId),
        ),
      );

    return rows.map((r) => r.statementId).filter((id): id is string => id !== null);
  }

  public async findStatementIdsByTransactionId(transactionId: string): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ statementId: expenseAdjustments.statementId })
      .from(expenseAdjustments)
      .where(
        and(eq(expenseAdjustments.originalTransactionId, transactionId), isNotNull(expenseAdjustments.statementId)),
      );

    return rows.map((r) => r.statementId).filter((id): id is string => id !== null);
  }

  public async findAccountEntriesByOwner(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Array<{ originalTransactionId: string; financialAccountId: string; amountCents: number }>> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [
      eq(expenseAdjustments.ownerUserId, ownerUserId),
      accountId
        ? eq(expenseAdjustments.financialAccountId, accountId)
        : isNotNull(expenseAdjustments.financialAccountId),
    ];

    const rows = await db
      .select({
        originalTransactionId: expenseAdjustments.originalTransactionId,
        financialAccountId: expenseAdjustments.financialAccountId,
        amountCents: expenseAdjustments.amountCents,
      })
      .from(expenseAdjustments)
      .where(and(...conditions));

    return rows
      .filter(
        (r): r is { originalTransactionId: string; financialAccountId: string; amountCents: number } =>
          r.financialAccountId !== null,
      )
      .map((r) => ({
        originalTransactionId: r.originalTransactionId,
        financialAccountId: r.financialAccountId,
        amountCents: parseDbSafeIntCents(r.amountCents),
      }));
  }

  public async findStatementRefundEntries(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Array<{ originalTransactionId: string; statementId: string; amountCents: number }>> {
    const unique = Array.from(new Set(statementIds));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({
        originalTransactionId: expenseAdjustments.originalTransactionId,
        statementId: expenseAdjustments.statementId,
        amountCents: expenseAdjustments.amountCents,
      })
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.ownerUserId, ownerUserId),
          eq(expenseAdjustments.kind, 'refund'),
          inArray(expenseAdjustments.statementId, unique),
        ),
      );

    return rows
      .filter(
        (r): r is { originalTransactionId: string; statementId: string; amountCents: number } => r.statementId !== null,
      )
      .map((r) => ({
        originalTransactionId: r.originalTransactionId,
        statementId: r.statementId,
        amountCents: parseDbSafeIntCents(r.amountCents),
      }));
  }

  public async create(adjustment: ExpenseAdjustment): Promise<ExpenseAdjustment> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(expenseAdjustments)
      .values({
        ownerUserId: adjustment.ownerUserId,
        originalTransactionId: adjustment.originalTransactionId,
        kind: adjustment.kind,
        description: adjustment.description,
        amountCents: adjustment.amountCents,
        currencyCode: adjustment.currencyCode,
        occurredOn: adjustment.occurredOn,
        financialAccountId: adjustment.financialAccountId,
        statementId: adjustment.statementId,
        createdAt: adjustment.createdAt,
      })
      .returning();

    return ExpenseAdjustmentMapper.toDomain(inserted!, adjustment.creditCardId);
  }

  public async deleteByOwnerAndTransactionIds(ownerUserId: string, transactionIds: readonly string[]): Promise<void> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(expenseAdjustments)
      .where(
        and(eq(expenseAdjustments.ownerUserId, ownerUserId), inArray(expenseAdjustments.originalTransactionId, unique)),
      );
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(expenseAdjustments).where(eq(expenseAdjustments.ownerUserId, ownerUserId));
  }
}
