import {
  DEFAULT_CURRENCY_CODE,
  getTodayIsoBrt,
  type BankCode,
  type CardBrand,
  type DashboardResponse,
  type FinancialAccountType,
  type StatementStatus,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import {
  accountBalancesView,
  monthlyCashflowSummaryView,
  monthlyExpensesByCategoryView,
  participantBalancesView,
  statementSummariesView,
} from '../../db/schema.js';

export interface ReportingRoutesOptions {
  db: DatabaseClient['db'];
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const dashboardQuerySchema = z
  .object({
    year: z.coerce
      .number({ invalid_type_error: 'Ano de referência inválido.' })
      .int('Ano de referência inválido.')
      .min(2000, 'Ano de referência inválido.')
      .max(2100, 'Ano de referência inválido.')
      .optional(),
    month: z.coerce
      .number({ invalid_type_error: 'Mês de referência inválido.' })
      .int('Mês de referência inválido.')
      .min(1, 'Mês de referência inválido.')
      .max(12, 'Mês de referência inválido.')
      .optional(),
  })
  .refine((v) => (v.year === undefined) === (v.month === undefined), {
    message: 'Informe o ano e o mês de referência juntos.',
  });

export async function registerReportingRoutes(
  app: FastifyInstance,
  options: ReportingRoutesOptions,
): Promise<void> {
  const { db, requireAuth } = options;

  app.get('/dashboard', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsedQuery = dashboardQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply
        .status(400)
        .send({ error: parsedQuery.error.issues[0]?.message ?? 'Parâmetros inválidos.' });
    }

    let referenceYear: number;
    let referenceMonth: number;
    if (parsedQuery.data.year !== undefined && parsedQuery.data.month !== undefined) {
      referenceYear = parsedQuery.data.year;
      referenceMonth = parsedQuery.data.month;
    } else {
      const [todayYear, todayMonth] = getTodayIsoBrt().split('-').map(Number) as [number, number];
      referenceYear = todayYear;
      referenceMonth = todayMonth;
    }

    const actorUserId = request.authUser!.id;

    const [accountRows, summaryRows, categoryRows, statementRows, participantBalanceRows] =
      await Promise.all([
        db
          .select()
          .from(accountBalancesView)
          .where(
            and(
              eq(accountBalancesView.ownerUserId, actorUserId),
              isNull(accountBalancesView.archivedAt),
            ),
          )
          .orderBy(asc(accountBalancesView.name)),
        db
          .select()
          .from(monthlyCashflowSummaryView)
          .where(
            and(
              eq(monthlyCashflowSummaryView.ownerUserId, actorUserId),
              eq(monthlyCashflowSummaryView.referenceYear, referenceYear),
              eq(monthlyCashflowSummaryView.referenceMonth, referenceMonth),
            ),
          )
          .limit(1),
        db
          .select()
          .from(monthlyExpensesByCategoryView)
          .where(
            and(
              eq(monthlyExpensesByCategoryView.ownerUserId, actorUserId),
              eq(monthlyExpensesByCategoryView.referenceYear, referenceYear),
              eq(monthlyExpensesByCategoryView.referenceMonth, referenceMonth),
            ),
          )
          .orderBy(
            desc(monthlyExpensesByCategoryView.totalExpenseCents),
            asc(monthlyExpensesByCategoryView.categoryName),
          ),
        db
          .select()
          .from(statementSummariesView)
          .where(
            and(
              eq(statementSummariesView.ownerUserId, actorUserId),
              eq(statementSummariesView.referenceYear, referenceYear),
              eq(statementSummariesView.referenceMonth, referenceMonth),
              or(
                isNull(statementSummariesView.creditCardArchivedAt),
                gt(statementSummariesView.totalExpensesCents, 0),
                gt(statementSummariesView.paidAmountCents, 0),
              ),
            ),
          )
          .orderBy(
            asc(statementSummariesView.dueDate),
            asc(statementSummariesView.creditCardName),
          ),
        db
          .select()
          .from(participantBalancesView)
          .where(
            and(
              eq(participantBalancesView.userId, actorUserId),
              ne(participantBalancesView.netBalanceCents, 0),
            ),
          )
          .orderBy(sql`ABS(${participantBalancesView.netBalanceCents}) DESC`),
      ]);

    const accounts = accountRows.map((row) => ({
      id: row.financialAccountId,
      name: row.name,
      type: row.type as FinancialAccountType,
      bankCode: row.bankCode as BankCode,
      initialBalanceCents: Number(row.initialBalanceCents),
      currentBalanceCents: Number(row.currentBalanceCents),
      currencyCode: row.currencyCode,
    }));

    const consolidatedBalanceCents = accounts.reduce(
      (sum, acc) => sum + acc.currentBalanceCents,
      0,
    );

    const summaryRow = summaryRows[0];
    const monthlySummary = {
      totalIncomeCents: Number(summaryRow?.totalIncomeCents ?? 0),
      totalExpenseCents: Number(summaryRow?.totalExpenseCents ?? 0),
      netBalanceCents: Number(summaryRow?.netBalanceCents ?? 0),
    };

    const expensesByCategory = categoryRows.map((row) => ({
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      totalExpenseCents: Number(row.totalExpenseCents),
      transactionCount: Number(row.transactionCount),
    }));

    const statements = statementRows.map((row) => ({
      statementId: row.statementId,
      creditCardId: row.creditCardId,
      creditCardName: row.creditCardName,
      creditCardBrand: row.creditCardBrand as CardBrand,
      referenceYear: row.referenceYear,
      referenceMonth: row.referenceMonth,
      closingDate: row.closingDate,
      dueDate: row.dueDate,
      status: row.status as StatementStatus,
      totalExpensesCents: Number(row.totalExpensesCents),
      refundCreditsCents: Number(row.refundCreditsCents),
      paidAmountCents: Number(row.paidAmountCents),
      remainingBalanceCents: Number(row.remainingBalanceCents),
    }));

    const totalStatementsExpensesCents = statements.reduce(
      (sum, stmt) => sum + stmt.totalExpensesCents,
      0,
    );
    const totalStatementsRemainingCents = statements.reduce(
      (sum, stmt) => sum + stmt.remainingBalanceCents,
      0,
    );

    const participantBalances = participantBalanceRows.map((row) => ({
      counterpartyUserId: row.counterpartyUserId,
      counterpartyName: row.counterpartyName,
      netBalanceCents: Number(row.netBalanceCents),
    }));

    const totalReceivableCents = participantBalances.reduce(
      (sum, item) => (item.netBalanceCents > 0 ? sum + item.netBalanceCents : sum),
      0,
    );
    const totalPayableCents = participantBalances.reduce(
      (sum, item) => (item.netBalanceCents < 0 ? sum + Math.abs(item.netBalanceCents) : sum),
      0,
    );

    const response: DashboardResponse = {
      referenceYear,
      referenceMonth,
      currencyCode: DEFAULT_CURRENCY_CODE,
      consolidatedBalanceCents,
      accounts,
      monthlySummary,
      expensesByCategory,
      statements,
      totalStatementsExpensesCents,
      totalStatementsRemainingCents,
      participantBalances,
      totalReceivableCents,
      totalPayableCents,
    };

    return reply.status(200).send(response);
  });
}
