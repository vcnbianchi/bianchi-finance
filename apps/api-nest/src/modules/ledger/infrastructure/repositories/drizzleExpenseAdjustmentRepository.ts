import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import type {
  ExpenseAdjustmentRepository,
  TransactionAdjustmentTotals,
} from '../../domain/repositories/expenseAdjustmentRepository.js';
import { ExpenseAdjustmentMapper } from '../mappers/ledgerMappers.js';
import { expenseAdjustments, statements } from '../schema.js';

export class DrizzleExpenseAdjustmentRepository implements ExpenseAdjustmentRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByTransactionIdAndOwner(
    transactionId: string,
    ownerUserId: string,
  ): Promise<ExpenseAdjustment[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({
        adj: expenseAdjustments,
        creditCardId: statements.creditCardId,
      })
      .from(expenseAdjustments)
      .leftJoin(statements, eq(expenseAdjustments.statementId, statements.id))
      .where(
        and(
          eq(expenseAdjustments.originalTransactionId, transactionId),
          eq(expenseAdjustments.ownerUserId, ownerUserId),
        ),
      )
      .orderBy(desc(expenseAdjustments.occurredOn), desc(expenseAdjustments.createdAt));

    return rows.map((row) => ExpenseAdjustmentMapper.toDomain(row.adj, row.creditCardId ?? null));
  }

  public async getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, TransactionAdjustmentTotals>> {
    if (transactionIds.length === 0) return new Map();
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({
        originalTransactionId: expenseAdjustments.originalTransactionId,
        refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
        reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.ownerUserId, ownerUserId),
          inArray(expenseAdjustments.originalTransactionId, [...transactionIds]),
        ),
      )
      .groupBy(expenseAdjustments.originalTransactionId);

    const map = new Map<string, TransactionAdjustmentTotals>();
    for (const row of rows) {
      map.set(row.originalTransactionId, {
        refundedCents: Number(row.refunded),
        reimbursedCents: Number(row.reimbursed),
      });
    }
    return map;
  }

  public async getTotalsByTransactionId(
    transactionId: string,
  ): Promise<TransactionAdjustmentTotals> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({
        refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
        reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(eq(expenseAdjustments.originalTransactionId, transactionId));

    return {
      refundedCents: Number(row?.refunded ?? 0),
      reimbursedCents: Number(row?.reimbursed ?? 0),
    };
  }

  public async findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]> {
    if (transactionIds.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({ statementId: expenseAdjustments.statementId })
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.ownerUserId, ownerUserId),
          inArray(expenseAdjustments.originalTransactionId, [...transactionIds]),
          isNotNull(expenseAdjustments.statementId),
        ),
      );

    return rows
      .map((r) => r.statementId)
      .filter((id): id is string => id !== null);
  }

  public async findStatementIdsByTransactionId(transactionId: string): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ statementId: expenseAdjustments.statementId })
      .from(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.originalTransactionId, transactionId),
          isNotNull(expenseAdjustments.statementId),
        ),
      );

    return rows
      .map((r) => r.statementId)
      .filter((id): id is string => id !== null);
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

  public async deleteByOwnerAndTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<void> {
    if (transactionIds.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(expenseAdjustments)
      .where(
        and(
          eq(expenseAdjustments.ownerUserId, ownerUserId),
          inArray(expenseAdjustments.originalTransactionId, [...transactionIds]),
        ),
      );
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(expenseAdjustments).where(eq(expenseAdjustments.ownerUserId, ownerUserId));
  }
}
