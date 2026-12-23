import {
  EXPENSE_ADJUSTMENT_KINDS,
  isValidIsoCalendarDate,
  type ExpenseAdjustmentDto,
  type ExpenseAdjustmentKind,
} from '@bianchi-finance/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { expenseAdjustments, statements, transactions } from '../../db/schema.js';
import { applySharedExpenseAdjustmentInTx } from '../sharing/sharingAdjustmentFacade.js';
import {
  LedgerHttpError,
  assertAccountOwned,
  assertCreditCardOwned,
  ensureStatementsForCycles,
  reconcileStatementStatus,
  uuidParamSchema,
  type LedgerRoutesOptions,
} from './ledgerService.js';
import { resolveStatementCycleForDate } from './statementCycle.js';

const createAdjustmentBodySchema = z.object({
  kind: z.enum(EXPENSE_ADJUSTMENT_KINDS, {
    errorMap: () => ({ message: 'Tipo inválido. Escolha Estorno ou Reembolso.' }),
  }),
  description: z
    .string({ required_error: 'Informe uma descrição para o ajuste.' })
    .trim()
    .min(1, 'Informe uma descrição para o ajuste.')
    .max(200, 'A descrição pode ter no máximo 200 caracteres.'),
  amountCents: z
    .number({ invalid_type_error: 'Informe um valor inteiro positivo em centavos.' })
    .int('O valor deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor do ajuste deve ser maior que zero.'),
  occurredOn: z
    .string({ required_error: 'Informe a data do ajuste.' })
    .refine(isValidIsoCalendarDate, {
      message: 'Data inválida. Use o formato AAAA-MM-DD.',
    }),
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable().optional(),
  creditCardId: z.string().uuid('Cartão de crédito inválido.').nullable().optional(),
  statementId: z.string().uuid('Fatura inválida.').nullable().optional(),
});

function toExpenseAdjustmentDto(row: {
  id: string;
  originalTransactionId: string;
  kind: string;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  createdAt: Date;
}): ExpenseAdjustmentDto {
  return {
    id: row.id,
    originalTransactionId: row.originalTransactionId,
    kind: row.kind as ExpenseAdjustmentKind,
    description: row.description,
    amountCents: Number(row.amountCents),
    currencyCode: row.currencyCode,
    occurredOn: row.occurredOn,
    financialAccountId: row.financialAccountId,
    creditCardId: row.creditCardId ?? null,
    statementId: row.statementId,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function registerAdjustmentRoutes(
  app: FastifyInstance,
  options: LedgerRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;
  const authGuard = { preHandler: [requireAuth] };
  const mutationGuard = { preHandler: [requireAuth, requireCsrf] };

  app.get('/transactions/:id/adjustments', authGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const actorUserId = request.authUser!.id;
    const [txRow] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.id, params.data.id),
          eq(transactions.ownerUserId, actorUserId),
          isNull(transactions.cancelledAt),
        ),
      )
      .limit(1);

    if (!txRow) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const rows = await db
      .select({
        id: expenseAdjustments.id,
        originalTransactionId: expenseAdjustments.originalTransactionId,
        kind: expenseAdjustments.kind,
        description: expenseAdjustments.description,
        amountCents: expenseAdjustments.amountCents,
        currencyCode: expenseAdjustments.currencyCode,
        occurredOn: expenseAdjustments.occurredOn,
        financialAccountId: expenseAdjustments.financialAccountId,
        creditCardId: statements.creditCardId,
        statementId: expenseAdjustments.statementId,
        createdAt: expenseAdjustments.createdAt,
      })
      .from(expenseAdjustments)
      .leftJoin(statements, eq(expenseAdjustments.statementId, statements.id))
      .where(
        and(
          eq(expenseAdjustments.originalTransactionId, txRow.id),
          eq(expenseAdjustments.ownerUserId, actorUserId),
        ),
      )
      .orderBy(desc(expenseAdjustments.occurredOn), desc(expenseAdjustments.createdAt));

    return reply.status(200).send({
      adjustments: rows.map(toExpenseAdjustmentDto),
    });
  });

  app.post('/transactions/:id/adjustments', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const parsedBody = createAdjustmentBodySchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({
        error: parsedBody.error.issues[0]?.message ?? 'Dados de ajuste inválidos.',
      });
    }

    const actorUserId = request.authUser!.id;
    const input = parsedBody.data;

    try {
      const created = await db.transaction(async (tx) => {
        // Lock the parent expense row scoped to ownerUserId (SEC-03 + concurrency safety).
        const [origTx] = await tx
          .select()
          .from(transactions)
          .where(
            and(eq(transactions.id, params.data.id), eq(transactions.ownerUserId, actorUserId)),
          )
          .for('update')
          .limit(1);

        if (!origTx) {
          throw new LedgerHttpError(404, 'Transação não encontrada.');
        }

        if (origTx.cancelledAt !== null) {
          throw new LedgerHttpError(
            409,
            'Não é possível registrar estorno ou reembolso em uma transação cancelada.',
          );
        }

        if (origTx.type !== 'expense') {
          throw new LedgerHttpError(
            400,
            'Estornos e reembolsos só podem ser vinculados a despesas.',
          );
        }

        const [totalsRow] = await tx
          .select({
            refundsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
            reimbursementsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
          })
          .from(expenseAdjustments)
          .where(
            and(
              eq(expenseAdjustments.originalTransactionId, origTx.id),
              eq(expenseAdjustments.ownerUserId, actorUserId),
            ),
          );

        const existingRefundsCents = Number(totalsRow?.refundsCents ?? 0);
        const existingReimbursementsCents = Number(totalsRow?.reimbursementsCents ?? 0);
        const totalAdjustedCents = existingRefundsCents + existingReimbursementsCents;
        const grossAmountCents = Number(origTx.amountCents);

        if (totalAdjustedCents + input.amountCents > grossAmountCents) {
          throw new LedgerHttpError(
            400,
            'A soma de estornos e reembolsos não pode ultrapassar o valor original da despesa.',
          );
        }

        let targetFinancialAccountId: string | null = null;
        let targetStatementId: string | null = null;
        let targetCreditCardId: string | null = null;

        if (input.kind === 'reimbursement') {
          if (input.creditCardId || input.statementId) {
            throw new LedgerHttpError(
              400,
              'Reembolsos de terceiros devem ser creditados em uma conta financeira, não em cartão de crédito.',
            );
          }
          if (!input.financialAccountId) {
            throw new LedgerHttpError(
              400,
              'Selecione a conta financeira onde o reembolso foi recebido.',
            );
          }
          await assertAccountOwned(tx, input.financialAccountId, actorUserId);
          targetFinancialAccountId = input.financialAccountId;
        } else {
          const explicitDestinations = [
            Boolean(input.financialAccountId),
            Boolean(input.statementId),
            Boolean(input.creditCardId),
          ].filter(Boolean).length;

          if (explicitDestinations > 1) {
            throw new LedgerHttpError(
              400,
              'Informe apenas um destino para o estorno: conta financeira, cartão de crédito ou fatura.',
            );
          }

          if (input.financialAccountId) {
            await assertAccountOwned(tx, input.financialAccountId, actorUserId);
            targetFinancialAccountId = input.financialAccountId;
          } else if (input.statementId) {
            const [stmt] = await tx
              .select({ id: statements.id, creditCardId: statements.creditCardId })
              .from(statements)
              .where(
                and(eq(statements.id, input.statementId), eq(statements.ownerUserId, actorUserId)),
              )
              .limit(1);
            if (!stmt) {
              throw new LedgerHttpError(404, 'Fatura de destino do estorno não encontrada.');
            }
            targetStatementId = stmt.id;
            targetCreditCardId = stmt.creditCardId;
          } else if (input.creditCardId) {
            const card = await assertCreditCardOwned(tx, input.creditCardId, actorUserId);
            const cycle = resolveStatementCycleForDate(
              input.occurredOn,
              card.closingDay,
              card.dueDay,
            );
            const [ensured] = await ensureStatementsForCycles(tx, card.id, actorUserId, [cycle]);
            targetStatementId = ensured!.id;
            targetCreditCardId = card.id;
          } else if (origTx.statementId) {
            const [stmt] = await tx
              .select({ id: statements.id, creditCardId: statements.creditCardId })
              .from(statements)
              .where(
                and(eq(statements.id, origTx.statementId), eq(statements.ownerUserId, actorUserId)),
              )
              .limit(1);
            targetStatementId = stmt?.id ?? null;
            targetCreditCardId = stmt?.creditCardId ?? null;
          } else if (origTx.financialAccountId) {
            targetFinancialAccountId = origTx.financialAccountId;
          }

          if (!targetFinancialAccountId && !targetStatementId) {
            throw new LedgerHttpError(
              400,
              'Selecione a conta financeira ou fatura de cartão para creditar o estorno.',
            );
          }
        }

        // Delegate shared-expense proportional refund allocation & reimbursement headroom to Sharing facade (ADR-0002).
        if (origTx.splitRule !== null) {
          await applySharedExpenseAdjustmentInTx(tx, {
            actorUserId,
            transactionId: origTx.id,
            kind: input.kind,
            amountCents: input.amountCents,
            grossAmountCents,
            existingRefundsCents,
            existingReimbursementsCents,
          });
        }

        const [inserted] = await tx
          .insert(expenseAdjustments)
          .values({
            ownerUserId: actorUserId,
            originalTransactionId: origTx.id,
            kind: input.kind,
            description: input.description,
            amountCents: input.amountCents,
            occurredOn: input.occurredOn,
            financialAccountId: targetFinancialAccountId,
            statementId: targetStatementId,
          })
          .returning();

        if (targetStatementId) {
          await reconcileStatementStatus(tx, targetStatementId, actorUserId);
        }

        return {
          ...inserted!,
          creditCardId: targetCreditCardId,
        };
      });

      return reply.status(201).send({ adjustment: toExpenseAdjustmentDto(created) });
    } catch (error) {
      if (error instanceof LedgerHttpError) {
        return reply.status(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });
}
