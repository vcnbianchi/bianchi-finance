import { API_ERROR_CODES, safeAddCents, UNCATEGORIZED_CATEGORY_FILTER } from '@bianchi-finance/shared';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { getPgErrorCode, getPgErrorConstraint } from '../../../../db/pgErrors.js';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { parseDbSafeIntCents, parseDbSafeIntCount } from '../../../../shared/infrastructure/database/moneyColumn.js';
import type { Transaction } from '../../domain/entities/transaction.js';
import type {
  SharedTransactionPatchFields,
  TransactionPageResult,
  TransactionQueryFilter,
  TransactionRepository,
  TransactionUpdateFields,
} from '../../domain/repositories/transactionRepository.js';
import { TransactionMapper } from '../mappers/transactionMapper.js';
import { transactions } from '../schema.js';

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function rethrowIfDuplicateImportNaturalKey(error: unknown): never {
  if (
    getPgErrorCode(error) === '23505' &&
    getPgErrorConstraint(error) === 'transactions_owner_import_natural_key_uidx'
  ) {
    throw new ConflictError(
      'Este lançamento já foi importado anteriormente. Marque o item como Ignorar ou Vincular para evitar duplicidade.',
      API_ERROR_CODES.IMPORT_ITEM_ALREADY_IMPORTED,
    );
  }
  throw error;
}

function throwVersionConflict(): never {
  throw new ConflictError(
    'Esta transação foi alterada recentemente. Recarregue os dados antes de salvar novamente.',
    API_ERROR_CODES.VERSION_CONFLICT,
  );
}

export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findPage(filter: TransactionQueryFilter): Promise<TransactionPageResult> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [eq(transactions.ownerUserId, filter.ownerUserId), isNull(transactions.cancelledAt)];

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
    if (filter.statementIds) {
      conditions.push(inArray(transactions.statementId, [...filter.statementIds]));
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

    const [aggregateRows, pageRows, expenseIdRows] = await Promise.all([
      db
        .select({
          totalItems: sql<string>`COUNT(*)`,
          totalIncome: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
          totalExpense: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
          totalTransfers: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'transfer'), 0)`,
          totalStatementPayments: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
        })
        .from(transactions)
        .where(whereClause),
      db
        .select()
        .from(transactions)
        .where(whereClause)
        .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt), desc(transactions.id))
        .limit(filter.pageSize)
        .offset(offset),
      db
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(whereClause, eq(transactions.type, 'expense'))),
    ]);

    const agg = aggregateRows[0];
    return {
      transactions: pageRows.map((row) => TransactionMapper.toDomain(row)),
      aggregates: {
        totalItems: parseDbSafeIntCount(agg?.totalItems),
        totalIncomeCents: parseDbSafeIntCents(agg?.totalIncome),
        grossExpenseCents: parseDbSafeIntCents(agg?.totalExpense),
        totalTransfersCents: parseDbSafeIntCents(agg?.totalTransfers),
        totalStatementPaymentsCents: parseDbSafeIntCents(agg?.totalStatementPayments),
        matchingExpenseIds: expenseIdRows.map((r) => r.id),
      },
    };
  }

  public async findActiveByIdAndOwner(id: string, ownerUserId: string): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId), isNull(transactions.cancelledAt)))
      .limit(1);

    return row ? TransactionMapper.toDomain(row) : null;
  }

  public async findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)))
      .for('update')
      .limit(1);

    return row ? TransactionMapper.toDomain(row) : null;
  }

  public async findByIdForUpdate(id: string): Promise<Transaction | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(transactions).where(eq(transactions.id, id)).for('update').limit(1);

    return row ? TransactionMapper.toDomain(row) : null;
  }

  public async findByIds(ids: readonly string[]): Promise<Transaction[]> {
    const unique = Array.from(new Set(ids));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db.select().from(transactions).where(inArray(transactions.id, unique));
    return rows.map((row) => TransactionMapper.toDomain(row));
  }

  public async findActiveIncomeExpenseByOwnerAndDateRange(
    ownerUserId: string,
    startDate: string,
    endDate: string,
  ): Promise<Transaction[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
          inArray(transactions.type, ['income', 'expense']),
          gte(transactions.occurredOn, startDate),
          lte(transactions.occurredOn, endDate),
        ),
      );

    return rows.map((row) => TransactionMapper.toDomain(row));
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
          and(eq(transactions.ownerUserId, ownerUserId), eq(transactions.installmentPurchaseId, installmentPurchaseId)),
        )
        .for('update');
    }

    const rows = await db
      .select()
      .from(transactions)
      .where(
        and(eq(transactions.ownerUserId, ownerUserId), eq(transactions.installmentPurchaseId, installmentPurchaseId)),
      )
      .orderBy(asc(transactions.installmentNumber));

    return rows.map((row) => TransactionMapper.toDomain(row));
  }

  public async create(transaction: Transaction): Promise<Transaction> {
    const db = this.unitOfWork.getExecutor();
    try {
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
          importNaturalKey: transaction.importNaturalKey,
          version: transaction.version,
          createdAt: transaction.createdAt,
          updatedAt: transaction.updatedAt,
        })
        .returning();

      return TransactionMapper.toDomain(inserted!, transaction.creditCardId);
    } catch (error) {
      rethrowIfDuplicateImportNaturalKey(error);
    }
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

    return inserted.map((row, index) => TransactionMapper.toDomain(row, items[index]?.creditCardId ?? null));
  }

  public async updateFields(
    id: string,
    ownerUserId: string,
    fields: TransactionUpdateFields,
    expectedVersion?: number,
  ): Promise<Transaction> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)];
    if (expectedVersion !== undefined) {
      conditions.push(eq(transactions.version, expectedVersion));
    }

    const [saved] = await db
      .update(transactions)
      .set({
        ...fields,
        version: sql`${transactions.version} + 1`,
      })
      .where(and(...conditions))
      .returning();

    if (!saved) {
      if (expectedVersion !== undefined) {
        throwVersionConflict();
      }
      throw new Error(`Expected transaction ${id} to exist during update.`);
    }

    return TransactionMapper.toDomain(saved);
  }

  public async updateSharedFields(
    id: string,
    fields: SharedTransactionPatchFields,
    updatedAt: Date,
    expectedVersion?: number,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [eq(transactions.id, id)];
    if (expectedVersion !== undefined) {
      conditions.push(eq(transactions.version, expectedVersion));
    }

    const updated = await db
      .update(transactions)
      .set({
        ...fields,
        updatedAt,
        version: sql`${transactions.version} + 1`,
      })
      .where(and(...conditions))
      .returning({ id: transactions.id });

    if (updated.length === 0 && expectedVersion !== undefined) {
      throwVersionConflict();
    }
  }

  public async updateOwnerPrivateMetadata(
    id: string,
    fields: { categoryId?: string | null; privateNotes?: string | null },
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
    expectedVersion?: number,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [eq(transactions.id, id)];
    if (expectedVersion !== undefined) {
      conditions.push(eq(transactions.version, expectedVersion));
    }

    const updated = await db
      .update(transactions)
      .set({
        cancelledAt,
        cancelledByUserId,
        cancellationReason: reason,
        updatedAt: cancelledAt,
        version: sql`${transactions.version} + 1`,
      })
      .where(and(...conditions))
      .returning({ id: transactions.id });

    if (updated.length === 0 && expectedVersion !== undefined) {
      throwVersionConflict();
    }
  }

  public async bumpVersion(id: string, updatedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactions)
      .set({
        updatedAt,
        version: sql`${transactions.version} + 1`,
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
        importNaturalKey: null,
        privateNotes: null,
        cancelledByUserId: sql`CASE WHEN ${transactions.cancelledByUserId} = ${ownerUserId} THEN NULL ELSE ${transactions.cancelledByUserId} END`,
        updatedAt,
      })
      .where(and(eq(transactions.ownerUserId, ownerUserId), inArray(transactions.id, [...transactionIds])));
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
    await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)));
  }

  public async deleteByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<void> {
    if (ids.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(transactions)
      .where(and(eq(transactions.ownerUserId, ownerUserId), inArray(transactions.id, [...ids])));
  }

  public async countByCategory(
    ownerUserId: string,
    categoryId?: string,
    activeOnly = true,
  ): Promise<Map<string, number>> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      categoryId ? eq(transactions.categoryId, categoryId) : isNotNull(transactions.categoryId),
    ];
    if (activeOnly) {
      conditions.push(isNull(transactions.cancelledAt));
    }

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
        map.set(row.categoryId, parseDbSafeIntCount(row.count));
      }
    }
    return map;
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
      .where(and(eq(transactions.ownerUserId, ownerUserId), eq(transactions.categoryId, fromCategoryId)));
  }

  public async getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>> {
    const db = this.unitOfWork.getExecutor();

    const primaryWhere: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      isNull(transactions.cancelledAt),
      accountId ? eq(transactions.financialAccountId, accountId) : isNotNull(transactions.financialAccountId),
    ];

    const destWhere: SQL[] = [
      eq(transactions.ownerUserId, ownerUserId),
      eq(transactions.type, 'transfer'),
      isNull(transactions.cancelledAt),
      accountId
        ? eq(transactions.destinationFinancialAccountId, accountId)
        : isNotNull(transactions.destinationFinancialAccountId),
    ];

    const [primaryRows, destRows] = await Promise.all([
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
    ]);

    const deltas = new Map<string, number>();
    const add = (id: string | null, amount: number) => {
      if (!id) return;
      deltas.set(id, safeAddCents(deltas.get(id) ?? 0, amount));
    };

    for (const r of primaryRows) add(r.accountId, parseDbSafeIntCents(r.delta));
    for (const r of destRows) add(r.accountId, parseDbSafeIntCents(r.delta));
    return deltas;
  }

  public async getStatementFlows(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Map<string, { expensesCents: number; paidAmountCents: number }>> {
    if (statementIds.length === 0) return new Map();
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({
        statementId: transactions.statementId,
        expensesCents: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
        paidAmountCents: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
          inArray(transactions.statementId, [...statementIds]),
        ),
      )
      .groupBy(transactions.statementId);

    const map = new Map<string, { expensesCents: number; paidAmountCents: number }>();
    for (const row of rows) {
      if (row.statementId) {
        map.set(row.statementId, {
          expensesCents: parseDbSafeIntCents(row.expensesCents),
          paidAmountCents: parseDbSafeIntCents(row.paidAmountCents),
        });
      }
    }
    return map;
  }

  public async findDuplicateCandidateRows(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<Transaction[]> {
    if (params.amountCentsList.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const uniqueAmounts = Array.from(new Set(params.amountCentsList));

    const rows = await db
      .select()
      .from(transactions)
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

    return rows.map((row) => TransactionMapper.toDomain(row));
  }

  public async findActiveByImportNaturalKeys(
    ownerUserId: string,
    naturalKeys: readonly string[],
  ): Promise<Transaction[]> {
    const uniqueKeys = Array.from(new Set(naturalKeys));
    if (uniqueKeys.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          isNull(transactions.cancelledAt),
          inArray(transactions.importNaturalKey, uniqueKeys),
        ),
      );

    return rows.map((row) => TransactionMapper.toDomain(row));
  }

  public async findActiveSummariesByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Transaction[]> {
    const uniqueIds = Array.from(new Set(transactionIds));
    if (uniqueIds.length === 0) return [];
    const db = this.unitOfWork.getExecutor();

    const rows = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          inArray(transactions.id, uniqueIds),
          inArray(transactions.type, ['income', 'expense']),
        ),
      );

    return rows.map((row) => TransactionMapper.toDomain(row));
  }

  public async setImportedDocumentId(
    id: string,
    ownerUserId: string,
    importedDocumentId: string,
    updatedAt: Date,
    importNaturalKey?: string | null,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    try {
      await db
        .update(transactions)
        .set({
          importedDocumentId,
          ...(importNaturalKey
            ? { importNaturalKey: sql`COALESCE(${transactions.importNaturalKey}, ${importNaturalKey})` }
            : {}),
          updatedAt,
        })
        .where(and(eq(transactions.id, id), eq(transactions.ownerUserId, ownerUserId)));
    } catch (error) {
      rethrowIfDuplicateImportNaturalKey(error);
    }
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(transactions).where(eq(transactions.ownerUserId, ownerUserId));
  }
}
