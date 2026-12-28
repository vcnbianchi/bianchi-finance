import {
  UNCATEGORIZED_CATEGORY_FILTER,
  type DuplicateCandidateTransactionDto,
  type ImportBatchItemType,
} from '@bianchi-finance/shared';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { Transaction } from '../../domain/entities/transaction.js';
import type {
  SharedTransactionPatchFields,
  TransactionListFilter,
  TransactionListPageResult,
  TransactionRepository,
  TransactionUpdateFields,
} from '../../domain/repositories/transactionRepository.js';
import { TransactionMapper } from '../mappers/ledgerMappers.js';
import { expenseAdjustments, statements, transactions } from '../schema.js';

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findPage(filter: TransactionListFilter): Promise<TransactionListPageResult> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [
      eq(transactions.ownerUserId, filter.ownerUserId),
      isNull(transactions.cancelledAt),
    ];

    if (filter.startDate) {
      conditions.push(gte(transactions.occurredOn, filter.startDate));
    }
    if (filter.endDate) {
      conditions.push(lte(transactions.occurredOn, filter.endDate));
    }
    if (filter.type) {
      conditions.push(eq(transactions.type, filter.type));
    }
    if (filter.financialAccountId) {
      conditions.push(
        or(
          eq(transactions.financialAccountId, filter.financialAccountId),
          eq(transactions.destinationFinancialAccountId, filter.financialAccountId),
        )!,
      );
    }
    if (filter.creditCardId) {
      conditions.push(eq(statements.creditCardId, filter.creditCardId));
    }
    if (filter.statementId) {
      conditions.push(eq(transactions.statementId, filter.statementId));
    }
    if (filter.categoryId === UNCATEGORIZED_CATEGORY_FILTER) {
      conditions.push(isNull(transactions.categoryId));
      conditions.push(inArray(transactions.type, ['income', 'expense']));
    } else if (filter.categoryId) {
      conditions.push(eq(transactions.categoryId, filter.categoryId));
    }
    if (filter.search && filter.search.length > 0) {
      conditions.push(ilike(transactions.description, `%${escapeIlikePattern(filter.search)}%`));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.pageSize;

    const [aggregateRows, pageRows, totalAdjRows] = await Promise.all([
      db
        .select({
          totalItems: sql<string>`COUNT(*)`,
          totalIncome: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
          totalExpense: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
          totalTransfers: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'transfer'), 0)`,
          totalStatementPayments: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
        })
        .from(transactions)
        .leftJoin(statements, eq(transactions.statementId, statements.id))
        .where(whereClause),
      db
        .select({
          tx: transactions,
          creditCardId: statements.creditCardId,
        })
        .from(transactions)
        .leftJoin(statements, eq(transactions.statementId, statements.id))
        .where(whereClause)
        .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt), desc(transactions.id))
        .limit(filter.pageSize)
        .offset(offset),
      db
        .select({
          totalAdjustments: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}), 0)`,
        })
        .from(expenseAdjustments)
        .innerJoin(transactions, eq(expenseAdjustments.originalTransactionId, transactions.id))
        .leftJoin(statements, eq(transactions.statementId, statements.id))
        .where(whereClause),
    ]);

    const agg = aggregateRows[0];
    return {
      transactions: pageRows.map((row) =>
        TransactionMapper.toDomain(row.tx, row.creditCardId ?? null),
      ),
      aggregates: {
        totalItems: Number(agg?.totalItems ?? 0),
        totalIncomeCents: Number(agg?.totalIncome ?? 0),
        grossExpenseCents: Number(agg?.totalExpense ?? 0),
        totalAdjustmentsCents: Number(totalAdjRows[0]?.totalAdjustments ?? 0),
        totalTransfersCents: Number(agg?.totalTransfers ?? 0),
        totalStatementPaymentsCents: Number(agg?.totalStatementPayments ?? 0),
      },
    };
  }

  public async findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
        ),
      )
      .limit(1);

    return row ? TransactionMapper.toDomain(row.tx, row.creditCardId ?? null) : null;
  }

  public async findByIdAndOwnerForUpdate(
    id: string,
    ownerUserId: string,
  ): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const locked = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)))
      .for('update')
      .limit(1);

    if (locked.length === 0) {
      return null;
    }

    const [row] = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? TransactionMapper.toDomain(row.tx, row.creditCardId ?? null) : null;
  }

  public async findByIdForUpdate(id: string): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const locked = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.id, id))
      .for('update')
      .limit(1);

    if (locked.length === 0) {
      return null;
    }

    const [row] = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(eq(transactions.id, id))
      .limit(1);

    return row ? TransactionMapper.toDomain(row.tx, row.creditCardId ?? null) : null;
  }

  public async findByIds(ids: readonly string[]): Promise<Transaction[]> {
    const unique = Array.from(new Set(ids));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(inArray(transactions.id, unique));

    return rows.map((row) => TransactionMapper.toDomain(row.tx, row.creditCardId ?? null));
  }

  public async findActiveIncomeExpenseByOwnerAndDateRange(
    ownerUserId: string,
    startDate: string,
    endDate: string,
  ): Promise<Transaction[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
          inArray(transactions.type, ['income', 'expense']),
          gte(transactions.occurredOn, startDate),
          lte(transactions.occurredOn, endDate),
        ),
      );

    return rows.map((row) => TransactionMapper.toDomain(row.tx, row.creditCardId ?? null));
  }

  public async findByInstallmentPurchase(
    installmentPurchaseId: string,
    ownerUserId: string,
    forUpdate = false,
  ): Promise<Transaction[]> {
    const db = this.unitOfWork.getExecutor();
    if (forUpdate) {
      await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.ownerUserId, ownerUserId),
            eq(transactions.installmentPurchaseId, installmentPurchaseId),
          ),
        )
        .for('update');
    }

    const rows = await db
      .select({
        tx: transactions,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.installmentPurchaseId, installmentPurchaseId),
        ),
      )
      .orderBy(asc(transactions.installmentNumber));

    return rows.map((row) => TransactionMapper.toDomain(row.tx, row.creditCardId ?? null));
  }

  public async create(transaction: Transaction): Promise<Transaction> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(transactions)
      .values({
        ownerUserId: transaction.ownerUserId,
        type: transaction.type,
        description: transaction.description,
        amountCents: transaction.amountCents,
        currencyCode: transaction.currencyCode,
        occurredOn: transaction.occurredOn,
        financialAccountId: transaction.financialAccountId,
        destinationFinancialAccountId: transaction.destinationFinancialAccountId,
        statementId: transaction.statementId,
        categoryId: transaction.categoryId,
        installmentPurchaseId: transaction.installmentPurchaseId,
        installmentNumber: transaction.installmentNumber,
        totalInstallments: transaction.totalInstallments,
        importedDocumentId: transaction.importedDocumentId,
        createdAt: transaction.createdAt,
        updatedAt: transaction.updatedAt,
      })
      .returning();

    return TransactionMapper.toDomain(inserted!, transaction.creditCardId);
  }

  public async createMany(items: readonly Transaction[]): Promise<Transaction[]> {
    if (items.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const inserted = await db
      .insert(transactions)
      .values(
        items.map((transaction) => ({
          ownerUserId: transaction.ownerUserId,
          type: transaction.type,
          description: transaction.description,
          amountCents: transaction.amountCents,
          currencyCode: transaction.currencyCode,
          occurredOn: transaction.occurredOn,
          financialAccountId: transaction.financialAccountId,
          destinationFinancialAccountId: transaction.destinationFinancialAccountId,
          statementId: transaction.statementId,
          categoryId: transaction.categoryId,
          installmentPurchaseId: transaction.installmentPurchaseId,
          installmentNumber: transaction.installmentNumber,
          totalInstallments: transaction.totalInstallments,
          importedDocumentId: transaction.importedDocumentId,
          createdAt: transaction.createdAt,
          updatedAt: transaction.updatedAt,
        })),
      )
      .returning();

    return inserted.map((row, index) =>
      TransactionMapper.toDomain(row, items[index]?.creditCardId ?? null),
    );
  }

  public async updateFields(
    id: string,
    ownerUserId: string,
    fields: TransactionUpdateFields,
    resolvedCreditCardId: string | null,
  ): Promise<Transaction> {
    const db = this.unitOfWork.getExecutor();
    const [saved] = await db
      .update(transactions)
      .set(fields)
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)))
      .returning();

    return TransactionMapper.toDomain(saved!, resolvedCreditCardId);
  }

  public async updateSharedFields(
    id: string,
    fields: SharedTransactionPatchFields,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({
        ...fields,
        updatedAt,
      })
      .where(eq(transactions.id, id));
  }

  public async cancelTransaction(
    id: string,
    cancelledByUserId: string,
    reason: string | null,
    cancelledAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({
        cancelledAt,
        cancelledByUserId,
        cancellationReason: reason,
        updatedAt: cancelledAt,
      })
      .where(eq(transactions.id, id));
  }

  public async detachPreservedSharedTransactionsForDeletedOwner(
    ownerUserId: string,
    transactionIds: readonly string[],
    updatedAt: Date,
  ): Promise<void> {
    if (transactionIds.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({
        ownerUserId: null,
        financialAccountId: null,
        destinationFinancialAccountId: null,
        statementId: null,
        categoryId: null,
        installmentPurchaseId: null,
        installmentNumber: null,
        totalInstallments: null,
        importedDocumentId: null,
        privateNotes: null,
        cancelledByUserId: sql`CASE WHEN ${transactions.cancelledByUserId} = ${ownerUserId} THEN NULL ELSE ${transactions.cancelledByUserId} END`,
        updatedAt,
      })
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          inArray(transactions.id, [...transactionIds]),
        ),
      );
  }

  public async deleteOwnerlessByIds(transactionIds: readonly string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(transactions)
      .where(and(isNull(transactions.ownerUserId), inArray(transactions.id, [...transactionIds])));
  }

  public async deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)));
  }

  public async deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void> {
    if (ids.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(transactions)
      .where(
        and(eq(transactions.ownerUserId, ownerUserId), inArray(transactions.id, [...ids])),
      );
  }

  public async countActiveByCategory(
    ownerUserId: string,
    categoryId?: string,
  ): Promise<Map<string, number>> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      isNull(transactions.cancelledAt),
      categoryId ? eq(transactions.categoryId, categoryId) : isNotNull(transactions.categoryId),
    ];

    const rows = await db
      .select({
        categoryId: transactions.categoryId,
        count: sql<string>`COUNT(*)`,
      })
      .from(transactions)
      .where(and(...conditions))
      .groupBy(transactions.categoryId);

    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.categoryId) {
        map.set(row.categoryId, Number(row.count));
      }
    }
    return map;
  }

  public async countAllByOwnerAndCategory(
    ownerUserId: string,
    categoryId: string,
  ): Promise<number> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({ count: sql<string>`COUNT(*)` })
      .from(transactions)
      .where(
        and(eq(transactions.ownerUserId, ownerUserId), eq(transactions.categoryId, categoryId)),
      );
    return Number(row?.count ?? 0);
  }

  public async reassignCategory(
    ownerUserId: string,
    fromCategoryId: string,
    toCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({ categoryId: toCategoryId, updatedAt })
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.categoryId, fromCategoryId),
        ),
      );
  }

  /**
   * Computes Financial Account balance deltas strictly from Ledger tables (transactions + expense_adjustments),
   * replacing PostgreSQL v_account_balances (ADR-0006). Settlement flows are merged via AccountExternalFlowPort.
   */
  public async getLedgerAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    const db = this.unitOfWork.getExecutor();

    const primaryWhere: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      isNull(transactions.cancelledAt),
      accountId
        ? eq(transactions.financialAccountId, accountId)
        : isNotNull(transactions.financialAccountId),
    ];

    const destWhere: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      eq(transactions.type, 'transfer'),
      isNull(transactions.cancelledAt),
      accountId
        ? eq(transactions.destinationFinancialAccountId, accountId)
        : isNotNull(transactions.destinationFinancialAccountId),
    ];

    const adjWhere: SQL[] = [
      eq(expenseAdjustments.ownerUserId, ownerUserId),
      isNull(transactions.cancelledAt),
      accountId
        ? eq(expenseAdjustments.financialAccountId, accountId)
        : isNotNull(expenseAdjustments.financialAccountId),
    ];

    const [primaryRows, destRows, adjRows] = await Promise.all([
      db
        .select({
          accountId: transactions.financialAccountId,
          delta: sql<string>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'income' THEN ${transactions.amountCents} WHEN ${transactions.type} IN ('expense', 'transfer', 'statement_payment') THEN -${transactions.amountCents} ELSE 0 END), 0)`,
        })
        .from(transactions)
        .where(and(...primaryWhere))
        .groupBy(transactions.financialAccountId),
      db
        .select({
          accountId: transactions.destinationFinancialAccountId,
          delta: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)`,
        })
        .from(transactions)
        .where(and(...destWhere))
        .groupBy(transactions.destinationFinancialAccountId),
      db
        .select({
          accountId: expenseAdjustments.financialAccountId,
          delta: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}), 0)`,
        })
        .from(expenseAdjustments)
        .innerJoin(transactions, eq(expenseAdjustments.originalTransactionId, transactions.id))
        .where(and(...adjWhere))
        .groupBy(expenseAdjustments.financialAccountId),
    ]);

    const deltas = new Map<string, number>();
    const add = (id: string | null, amount: number) => {
      if (!id) return;
      deltas.set(id, (deltas.get(id) ?? 0) + amount);
    };

    for (const r of primaryRows) add(r.accountId, Number(r.delta));
    for (const r of destRows) add(r.accountId, Number(r.delta));
    for (const r of adjRows) add(r.accountId, Number(r.delta));

    return deltas;
  }

  public async findDuplicateCandidates(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<DuplicateCandidateTransactionDto[]> {
    if (params.amountCentsList.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const uniqueAmounts = Array.from(new Set(params.amountCentsList));

    const rows = await db
      .select({
        id: transactions.id,
        type: transactions.type,
        description: transactions.description,
        amountCents: transactions.amountCents,
        occurredOn: transactions.occurredOn,
        financialAccountId: transactions.financialAccountId,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
          inArray(transactions.type, ['income', 'expense']),
          inArray(transactions.amountCents, uniqueAmounts),
          gte(transactions.occurredOn, params.minOccurredOn),
          lte(transactions.occurredOn, params.maxOccurredOn),
        ),
      );

    return rows.map((row) => ({
      id: row.id,
      type: row.type as ImportBatchItemType,
      description: row.description,
      amountCents: Number(row.amountCents),
      occurredOn: row.occurredOn,
      financialAccountId: row.financialAccountId,
      creditCardId: row.creditCardId ?? null,
    }));
  }

  public async getSummariesByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>> {
    const uniqueIds = Array.from(new Set(transactionIds));
    if (uniqueIds.length === 0) return new Map();
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select({
        id: transactions.id,
        type: transactions.type,
        description: transactions.description,
        amountCents: transactions.amountCents,
        occurredOn: transactions.occurredOn,
        financialAccountId: transactions.financialAccountId,
        creditCardId: statements.creditCardId,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          inArray(transactions.id, uniqueIds),
          inArray(transactions.type, ['income', 'expense']),
        ),
      );

    const map = new Map<string, DuplicateCandidateTransactionDto>();
    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        type: row.type as ImportBatchItemType,
        description: row.description,
        amountCents: Number(row.amountCents),
        occurredOn: row.occurredOn,
        financialAccountId: row.financialAccountId,
        creditCardId: row.creditCardId ?? null,
      });
    }
    return map;
  }

  public async setImportedDocumentId(
    id: string,
    ownerUserId: string,
    importedDocumentId: string,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({ importedDocumentId, updatedAt })
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)));
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(transactions).where(eq(transactions.ownerUserId, ownerUserId));
  }
}
