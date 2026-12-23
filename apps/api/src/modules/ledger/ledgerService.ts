import type { StatementStatus, TransactionDto, TransactionType } from '@bianchi-finance/shared';
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import {
  categories,
  creditCards,
  financialAccounts,
  statements,
  transactions,
} from '../../db/schema.js';
import {
  getTodayIsoBrt,
  resolveStatementCycleForDate,
  type StatementCycleInfo,
} from './statementCycle.js';

export interface LedgerRoutesOptions {
  db: DatabaseClient['db'];
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  requireCsrf: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

export type DbExecutor =
  | DatabaseClient['db']
  | Parameters<Parameters<DatabaseClient['db']['transaction']>[0]>[0];

export interface StatementTotals {
  totalExpensesCents: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
}

export interface TransactionLinks {
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export interface TransactionWriteInput extends TransactionLinks {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
}

export interface ResolvedTransactionFields {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export interface TransactionRowWithCard {
  id: string;
  type: string;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
  installmentPurchaseId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export class LedgerHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'LedgerHttpError';
  }
}

export const uuidParamSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

export const TRANSACTION_WITH_CARD_SELECT = {
  id: transactions.id,
  type: transactions.type,
  description: transactions.description,
  amountCents: transactions.amountCents,
  currencyCode: transactions.currencyCode,
  occurredOn: transactions.occurredOn,
  financialAccountId: transactions.financialAccountId,
  destinationFinancialAccountId: transactions.destinationFinancialAccountId,
  creditCardId: statements.creditCardId,
  statementId: transactions.statementId,
  categoryId: transactions.categoryId,
  installmentPurchaseId: transactions.installmentPurchaseId,
  installmentNumber: transactions.installmentNumber,
  totalInstallments: transactions.totalInstallments,
  createdAt: transactions.createdAt,
  updatedAt: transactions.updatedAt,
} as const;

export function toTransactionDto(row: TransactionRowWithCard): TransactionDto {
  return {
    id: row.id,
    type: row.type as TransactionType,
    description: row.description,
    amountCents: row.amountCents,
    currencyCode: row.currencyCode,
    occurredOn: row.occurredOn,
    financialAccountId: row.financialAccountId,
    destinationFinancialAccountId: row.destinationFinancialAccountId,
    creditCardId: row.creditCardId,
    statementId: row.statementId,
    categoryId: row.categoryId,
    installmentPurchaseId: row.installmentPurchaseId,
    installmentNumber: row.installmentNumber,
    totalInstallments: row.totalInstallments,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getAccountTransactionDeltasMap(
  db: DbExecutor,
  ownerUserId: string,
  accountId?: string,
): Promise<Map<string, number>> {
  const originFilter = accountId
    ? sql`AND financial_account_id = ${accountId}`
    : sql`AND financial_account_id IS NOT NULL`;
  const destinationFilter = accountId
    ? sql`AND destination_financial_account_id = ${accountId}`
    : sql`AND destination_financial_account_id IS NOT NULL`;

  const result = await db.execute<{ account_id: string; delta_cents: string }>(sql`
    SELECT account_id, COALESCE(SUM(delta_cents), 0)::text AS delta_cents
    FROM (
      SELECT financial_account_id AS account_id,
             CASE
               WHEN type = 'income' THEN amount_cents
               WHEN type IN ('expense', 'transfer', 'statement_payment') THEN -amount_cents
               ELSE 0
             END AS delta_cents
      FROM transactions
      WHERE owner_user_id = ${ownerUserId}
        ${originFilter}
      UNION ALL
      SELECT destination_financial_account_id AS account_id,
             amount_cents AS delta_cents
      FROM transactions
      WHERE owner_user_id = ${ownerUserId}
        AND type = 'transfer'
        ${destinationFilter}
    ) account_flows
    GROUP BY account_id
  `);

  const deltas = new Map<string, number>();
  for (const row of result.rows) {
    deltas.set(row.account_id, Number(row.delta_cents));
  }
  return deltas;
}

export async function getStatementTotalsMap(
  db: DbExecutor,
  ownerUserId: string,
  statementIds?: string[],
): Promise<Map<string, StatementTotals>> {
  if (statementIds && statementIds.length === 0) {
    return new Map();
  }

  const whereConditions: SQL[] = [
    eq(transactions.ownerUserId, ownerUserId),
    statementIds
      ? inArray(transactions.statementId, statementIds)
      : sql`${transactions.statementId} IS NOT NULL`,
  ];

  const rows = await db
    .select({
      statementId: transactions.statementId,
      totalExpenses: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
      totalPaid: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
    })
    .from(transactions)
    .where(and(...whereConditions))
    .groupBy(transactions.statementId);

  const map = new Map<string, StatementTotals>();
  for (const row of rows) {
    if (!row.statementId) continue;
    const totalExpensesCents = Number(row.totalExpenses);
    const paidAmountCents = Number(row.totalPaid);
    map.set(row.statementId, {
      totalExpensesCents,
      paidAmountCents,
      remainingBalanceCents: totalExpensesCents - paidAmountCents,
    });
  }
  return map;
}

export async function getCategoryTransactionCountsMap(
  db: DbExecutor,
  ownerUserId: string,
  categoryId?: string,
): Promise<Map<string, number>> {
  const whereConditions: SQL[] = [
    eq(transactions.ownerUserId, ownerUserId),
    categoryId
      ? eq(transactions.categoryId, categoryId)
      : sql`${transactions.categoryId} IS NOT NULL`,
  ];

  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      count: sql<string>`COUNT(*)`,
    })
    .from(transactions)
    .where(and(...whereConditions))
    .groupBy(transactions.categoryId);

  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.categoryId) {
      map.set(row.categoryId, Number(row.count));
    }
  }
  return map;
}

async function assertAccountOwned(
  tx: DbExecutor,
  accountId: string,
  ownerUserId: string,
  notFoundMessage = 'Conta financeira não encontrada.',
): Promise<void> {
  const [account] = await tx
    .select({ id: financialAccounts.id })
    .from(financialAccounts)
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.ownerUserId, ownerUserId)))
    .limit(1);

  if (!account) {
    throw new LedgerHttpError(404, notFoundMessage);
  }
}

export async function assertCategoryOwned(
  tx: DbExecutor,
  categoryId: string,
  ownerUserId: string,
): Promise<void> {
  const [category] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.ownerUserId, ownerUserId)))
    .limit(1);

  if (!category) {
    throw new LedgerHttpError(404, 'Categoria não encontrada.');
  }
}

async function assertStatementOwned(
  tx: DbExecutor,
  statementId: string,
  ownerUserId: string,
): Promise<{ id: string; creditCardId: string }> {
  const [stmt] = await tx
    .select({ id: statements.id, creditCardId: statements.creditCardId })
    .from(statements)
    .where(and(eq(statements.id, statementId), eq(statements.ownerUserId, ownerUserId)))
    .limit(1);

  if (!stmt) {
    throw new LedgerHttpError(404, 'Fatura não encontrada.');
  }
  return stmt;
}

export async function assertCreditCardOwned(
  tx: DbExecutor,
  creditCardId: string,
  ownerUserId: string,
): Promise<{ id: string; closingDay: number; dueDay: number }> {
  const [card] = await tx
    .select({
      id: creditCards.id,
      closingDay: creditCards.closingDay,
      dueDay: creditCards.dueDay,
    })
    .from(creditCards)
    .where(and(eq(creditCards.id, creditCardId), eq(creditCards.ownerUserId, ownerUserId)))
    .limit(1);

  if (!card) {
    throw new LedgerHttpError(404, 'Cartão de crédito não encontrado.');
  }

  return card;
}

export interface EnsuredStatementRow {
  id: string;
  creditCardId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: string;
}

export async function ensureStatementsForCycles(
  tx: DbExecutor,
  creditCardId: string,
  ownerUserId: string,
  cycles: readonly StatementCycleInfo[],
): Promise<EnsuredStatementRow[]> {
  if (cycles.length === 0) return [];

  await tx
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

  const rows = await tx
    .select({
      id: statements.id,
      creditCardId: statements.creditCardId,
      referenceYear: statements.referenceYear,
      referenceMonth: statements.referenceMonth,
      closingDate: statements.closingDate,
      dueDate: statements.dueDate,
      status: statements.status,
    })
    .from(statements)
    .where(
      and(
        eq(statements.creditCardId, creditCardId),
        eq(statements.ownerUserId, ownerUserId),
        or(...periodFilters),
      ),
    );

  const rowByKey = new Map(rows.map((r) => [`${r.referenceYear}-${r.referenceMonth}`, r]));
  return cycles.map((cycle) => {
    const matched = rowByKey.get(`${cycle.referenceYear}-${cycle.referenceMonth}`);
    if (!matched) {
      throw new LedgerHttpError(500, 'Não foi possível localizar a fatura do cartão.');
    }
    return matched;
  });
}

async function ensureStatementForCardPurchase(
  tx: DbExecutor,
  creditCardId: string,
  occurredOn: string,
  ownerUserId: string,
): Promise<{ id: string; creditCardId: string }> {
  const card = await assertCreditCardOwned(tx, creditCardId, ownerUserId);
  const cycle = resolveStatementCycleForDate(occurredOn, card.closingDay, card.dueDay);
  const [stmt] = await ensureStatementsForCycles(tx, card.id, ownerUserId, [cycle]);
  return stmt!;
}

export async function reconcileStatementsStatuses(
  tx: DbExecutor,
  statementIds: readonly string[],
  ownerUserId: string,
): Promise<Map<string, StatementStatus>> {
  const uniqueIds = Array.from(new Set(statementIds));
  const nextStatusById = new Map<string, StatementStatus>();
  if (uniqueIds.length === 0) return nextStatusById;

  const [stmtRows, totalsMap] = await Promise.all([
    tx
      .select({ id: statements.id, closingDate: statements.closingDate, status: statements.status })
      .from(statements)
      .where(and(eq(statements.ownerUserId, ownerUserId), inArray(statements.id, uniqueIds))),
    getStatementTotalsMap(tx, ownerUserId, uniqueIds),
  ]);

  const todayIso = getTodayIsoBrt();
  const idsToUpdateByStatus: Record<StatementStatus, string[]> = {
    open: [],
    closed: [],
    paid: [],
  };

  for (const stmt of stmtRows) {
    const totals = totalsMap.get(stmt.id);
    const totalExpensesCents = totals?.totalExpensesCents ?? 0;
    const paidAmountCents = totals?.paidAmountCents ?? 0;

    let nextStatus: StatementStatus;
    if (totalExpensesCents > 0 && paidAmountCents >= totalExpensesCents) {
      nextStatus = 'paid';
    } else if (todayIso > stmt.closingDate) {
      nextStatus = 'closed';
    } else {
      nextStatus = 'open';
    }

    nextStatusById.set(stmt.id, nextStatus);
    if (stmt.status !== nextStatus) {
      idsToUpdateByStatus[nextStatus].push(stmt.id);
    }
  }

  for (const status of ['open', 'closed', 'paid'] as const) {
    const ids = idsToUpdateByStatus[status];
    if (ids.length > 0) {
      await tx
        .update(statements)
        .set({ status })
        .where(and(eq(statements.ownerUserId, ownerUserId), inArray(statements.id, ids)));
    }
  }

  return nextStatusById;
}

export async function reconcileStatementStatus(
  tx: DbExecutor,
  statementId: string,
  ownerUserId: string,
): Promise<void> {
  await reconcileStatementsStatuses(tx, [statementId], ownerUserId);
}

type TypeResolver = (
  tx: DbExecutor,
  ownerUserId: string,
  input: TransactionWriteInput,
) => Promise<{ fields: ResolvedTransactionFields; creditCardId: string | null }>;

const TRANSACTION_TYPE_RESOLVERS: Record<TransactionType, TypeResolver> = {
  async income(tx, ownerUserId, input) {
    if (!input.financialAccountId) {
      throw new LedgerHttpError(400, 'Informe a conta financeira para registrar uma receita.');
    }
    if (input.destinationFinancialAccountId || input.creditCardId || input.statementId) {
      throw new LedgerHttpError(
        400,
        'Receitas devem ser vinculadas apenas a uma conta financeira.',
      );
    }
    await assertAccountOwned(tx, input.financialAccountId, ownerUserId);
    if (input.categoryId) {
      await assertCategoryOwned(tx, input.categoryId, ownerUserId);
    }
    return {
      fields: {
        type: 'income',
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: null,
        statementId: null,
        categoryId: input.categoryId,
      },
      creditCardId: null,
    };
  },

  async expense(tx, ownerUserId, input) {
    if (input.destinationFinancialAccountId) {
      throw new LedgerHttpError(400, 'Despesas não utilizam conta de destino.');
    }

    const usesAccount = input.financialAccountId !== null;
    const usesCardOrStatement = input.creditCardId !== null || input.statementId !== null;

    if (usesAccount && usesCardOrStatement) {
      throw new LedgerHttpError(
        400,
        'Escolha uma conta financeira ou um cartão de crédito, nunca ambos.',
      );
    }
    if (!usesAccount && !usesCardOrStatement) {
      throw new LedgerHttpError(
        400,
        'Informe a conta financeira ou o cartão de crédito da despesa.',
      );
    }

    if (input.categoryId) {
      await assertCategoryOwned(tx, input.categoryId, ownerUserId);
    }

    if (usesAccount) {
      await assertAccountOwned(tx, input.financialAccountId!, ownerUserId);
      return {
        fields: {
          type: 'expense',
          description: input.description,
          amountCents: input.amountCents,
          occurredOn: input.occurredOn,
          financialAccountId: input.financialAccountId,
          destinationFinancialAccountId: null,
          statementId: null,
          categoryId: input.categoryId,
        },
        creditCardId: null,
      };
    }

    let resolvedStatement: { id: string; creditCardId: string };
    if (input.statementId) {
      resolvedStatement = await assertStatementOwned(tx, input.statementId, ownerUserId);
      if (input.creditCardId && input.creditCardId !== resolvedStatement.creditCardId) {
        throw new LedgerHttpError(400, 'A fatura selecionada não pertence ao cartão informado.');
      }
    } else {
      resolvedStatement = await ensureStatementForCardPurchase(
        tx,
        input.creditCardId!,
        input.occurredOn,
        ownerUserId,
      );
    }

    return {
      fields: {
        type: 'expense',
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: null,
        destinationFinancialAccountId: null,
        statementId: resolvedStatement.id,
        categoryId: input.categoryId,
      },
      creditCardId: resolvedStatement.creditCardId,
    };
  },

  async transfer(tx, ownerUserId, input) {
    if (!input.financialAccountId || !input.destinationFinancialAccountId) {
      throw new LedgerHttpError(
        400,
        'Informe a conta de origem e a conta de destino da transferência.',
      );
    }
    if (input.financialAccountId === input.destinationFinancialAccountId) {
      throw new LedgerHttpError(400, 'A conta de destino deve ser diferente da conta de origem.');
    }
    if (input.creditCardId || input.statementId) {
      throw new LedgerHttpError(400, 'Transferências ocorrem apenas entre contas financeiras.');
    }
    if (input.categoryId) {
      throw new LedgerHttpError(400, 'Transferências não possuem categoria de receita ou despesa.');
    }

    await assertAccountOwned(
      tx,
      input.financialAccountId,
      ownerUserId,
      'Conta de origem não encontrada.',
    );
    await assertAccountOwned(
      tx,
      input.destinationFinancialAccountId,
      ownerUserId,
      'Conta de destino não encontrada.',
    );

    return {
      fields: {
        type: 'transfer',
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: input.destinationFinancialAccountId,
        statementId: null,
        categoryId: null,
      },
      creditCardId: null,
    };
  },

  async statement_payment(tx, ownerUserId, input) {
    if (!input.financialAccountId || !input.statementId) {
      throw new LedgerHttpError(
        400,
        'Informe a conta pagadora e a fatura para registrar um pagamento de fatura.',
      );
    }
    if (input.destinationFinancialAccountId) {
      throw new LedgerHttpError(400, 'Pagamento de fatura não utiliza conta de destino.');
    }
    if (input.categoryId) {
      throw new LedgerHttpError(
        400,
        'Pagamento de fatura não possui categoria de receita ou despesa.',
      );
    }

    await assertAccountOwned(tx, input.financialAccountId, ownerUserId);
    const ownedStmt = await assertStatementOwned(tx, input.statementId, ownerUserId);
    if (input.creditCardId && input.creditCardId !== ownedStmt.creditCardId) {
      throw new LedgerHttpError(400, 'A fatura selecionada não pertence ao cartão informado.');
    }

    return {
      fields: {
        type: 'statement_payment',
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: null,
        statementId: ownedStmt.id,
        categoryId: null,
      },
      creditCardId: ownedStmt.creditCardId,
    };
  },
};

export async function resolveAndValidateTransactionInput(
  tx: DbExecutor,
  ownerUserId: string,
  input: TransactionWriteInput,
): Promise<{ fields: ResolvedTransactionFields; creditCardId: string | null }> {
  return TRANSACTION_TYPE_RESOLVERS[input.type](tx, ownerUserId, input);
}

export function mergePatchTransactionLinks(
  existing: TransactionLinks & { type: TransactionType; occurredOn: string },
  patch: Partial<TransactionLinks> & { type?: TransactionType; occurredOn?: string },
): TransactionLinks {
  const nextType = patch.type ?? existing.type;
  const typeChanged = patch.type !== undefined && patch.type !== existing.type;

  if (typeChanged) {
    return {
      financialAccountId: patch.financialAccountId ?? null,
      destinationFinancialAccountId: patch.destinationFinancialAccountId ?? null,
      creditCardId: patch.creditCardId ?? null,
      statementId: patch.statementId ?? null,
      categoryId: patch.categoryId ?? null,
    };
  }

  if (nextType === 'expense') {
    const sentAccount = patch.financialAccountId !== undefined && patch.financialAccountId !== null;
    const sentCard = patch.creditCardId !== undefined && patch.creditCardId !== null;
    const sentStatement = patch.statementId !== undefined && patch.statementId !== null;
    const occurredOnChanged =
      patch.occurredOn !== undefined && patch.occurredOn !== existing.occurredOn;

    const categoryId = patch.categoryId !== undefined ? patch.categoryId : existing.categoryId;
    const destinationFinancialAccountId = patch.destinationFinancialAccountId ?? null;

    if (sentAccount && !sentCard && !sentStatement) {
      return {
        financialAccountId: patch.financialAccountId!,
        destinationFinancialAccountId,
        creditCardId: null,
        statementId: null,
        categoryId,
      };
    }

    if ((sentCard || sentStatement) && !sentAccount) {
      // Explicit statementId overrides cycle recalculation; changing card without statementId recalculates.
      return {
        financialAccountId: null,
        destinationFinancialAccountId,
        creditCardId:
          patch.creditCardId !== undefined
            ? patch.creditCardId
            : sentStatement
              ? null
              : existing.creditCardId,
        statementId: sentStatement ? patch.statementId! : null,
        categoryId,
      };
    }

    // No funding source switch: preserve existing statement unless occurredOn changed on a card expense.
    const nextCreditCardId =
      patch.creditCardId !== undefined ? patch.creditCardId : existing.creditCardId;
    const nextStatementId =
      patch.statementId !== undefined
        ? patch.statementId
        : occurredOnChanged && nextCreditCardId
          ? null
          : existing.statementId;

    return {
      financialAccountId:
        patch.financialAccountId !== undefined
          ? patch.financialAccountId
          : existing.financialAccountId,
      destinationFinancialAccountId,
      creditCardId: nextCreditCardId,
      statementId: nextStatementId,
      categoryId,
    };
  }

  const nextStatementId =
    patch.statementId !== undefined ? patch.statementId : existing.statementId;
  const nextCreditCardId =
    patch.creditCardId !== undefined
      ? patch.creditCardId
      : nextType === 'statement_payment' && patch.statementId !== undefined
        ? null
        : existing.creditCardId;

  return {
    financialAccountId:
      patch.financialAccountId !== undefined
        ? patch.financialAccountId
        : existing.financialAccountId,
    destinationFinancialAccountId:
      patch.destinationFinancialAccountId !== undefined
        ? patch.destinationFinancialAccountId
        : existing.destinationFinancialAccountId,
    creditCardId: nextCreditCardId,
    statementId: nextStatementId,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
  };
}
