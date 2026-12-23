import {
  TRANSACTION_TYPES,
  UNCATEGORIZED_CATEGORY_FILTER,
  type TransactionListResponse,
  type TransactionType,
} from '@bianchi-finance/shared';
import { and, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { recordAuditEntry } from '../../db/auditWriter.js';
import {
  expenseAdjustments,
  statements,
  transactionShares,
  transactions,
  type StoredAuditChanges,
} from '../../db/schema.js';
import {
  LedgerHttpError,
  TRANSACTION_WITH_CARD_SELECT,
  mergePatchTransactionLinks,
  reconcileStatementStatus,
  resolveAndValidateTransactionInput,
  toTransactionDto,
  uuidParamSchema,
  type LedgerRoutesOptions,
} from './ledgerService.js';
import { isValidIsoCalendarDate } from './statementCycle.js';

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' });

const optionalUuidOrNull = z.string().uuid('Identificador inválido.').nullable().optional();

const createTransactionSchema = z.object({
  type: z.enum(TRANSACTION_TYPES, {
    errorMap: () => ({ message: 'Tipo de transação inválido.' }),
  }),
  description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200),
  amountCents: z
    .number()
    .int('O valor deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor da transação deve ser maior que zero.'),
  occurredOn: isoDateSchema,
  financialAccountId: optionalUuidOrNull,
  destinationFinancialAccountId: optionalUuidOrNull,
  creditCardId: optionalUuidOrNull,
  statementId: optionalUuidOrNull,
  categoryId: optionalUuidOrNull,
});

const updateTransactionSchema = z
  .object({
    type: z
      .enum(TRANSACTION_TYPES, {
        errorMap: () => ({ message: 'Tipo de transação inválido.' }),
      })
      .optional(),
    description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200).optional(),
    amountCents: z
      .number()
      .int('O valor deve ser um número inteiro em centavos.')
      .safe('Valor fora do limite suportado.')
      .positive('O valor da transação deve ser maior que zero.')
      .optional(),
    occurredOn: isoDateSchema.optional(),
    financialAccountId: optionalUuidOrNull,
    destinationFinancialAccountId: optionalUuidOrNull,
    creditCardId: optionalUuidOrNull,
    statementId: optionalUuidOrNull,
    categoryId: optionalUuidOrNull,
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });

const listTransactionsQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  financialAccountId: z.string().uuid('Conta financeira inválida.').optional(),
  creditCardId: z.string().uuid('Cartão de crédito inválido.').optional(),
  statementId: z.string().uuid('Fatura inválida.').optional(),
  categoryId: z
    .union([z.literal(UNCATEGORIZED_CATEGORY_FILTER), z.string().uuid('Categoria inválida.')])
    .optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function registerTransactionRoutes(
  app: FastifyInstance,
  options: LedgerRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;
  const authGuard = { preHandler: [requireAuth] };
  const mutationGuard = { preHandler: [requireAuth, requireCsrf] };

  app.get('/transactions', authGuard, async (request, reply) => {
    const parsedQuery = listTransactionsQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) {
      return reply
        .status(400)
        .send({ error: parsedQuery.error.issues[0]?.message ?? 'Filtros inválidos.' });
    }

    const q = parsedQuery.data;
    if (q.startDate && q.endDate && q.startDate > q.endDate) {
      return reply
        .status(400)
        .send({ error: 'A data inicial deve ser anterior ou igual à data final.' });
    }

    const actorUserId = request.authUser!.id;
    const conditions: SQL[] = [
      eq(transactions.ownerUserId, actorUserId),
      isNull(transactions.cancelledAt),
    ];

    if (q.startDate) {
      conditions.push(gte(transactions.occurredOn, q.startDate));
    }
    if (q.endDate) {
      conditions.push(lte(transactions.occurredOn, q.endDate));
    }
    if (q.type) {
      conditions.push(eq(transactions.type, q.type));
    }
    if (q.financialAccountId) {
      conditions.push(
        or(
          eq(transactions.financialAccountId, q.financialAccountId),
          eq(transactions.destinationFinancialAccountId, q.financialAccountId),
        )!,
      );
    }
    if (q.creditCardId) {
      conditions.push(eq(statements.creditCardId, q.creditCardId));
    }
    if (q.statementId) {
      conditions.push(eq(transactions.statementId, q.statementId));
    }
    if (q.categoryId === UNCATEGORIZED_CATEGORY_FILTER) {
      // Transfers and statement payments cannot have categories, so exclude them from "Sem categoria".
      conditions.push(isNull(transactions.categoryId));
      conditions.push(inArray(transactions.type, ['income', 'expense']));
    } else if (q.categoryId) {
      conditions.push(eq(transactions.categoryId, q.categoryId));
    }
    if (q.search && q.search.length > 0) {
      conditions.push(ilike(transactions.description, `%${escapeIlikePattern(q.search)}%`));
    }

    const whereClause = and(...conditions);

    const [aggregateRow] = await db
      .select({
        totalItems: sql<string>`COUNT(*)`,
        totalIncome: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'income'), 0)`,
        totalExpense: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'expense'), 0)`,
        totalTransfers: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'transfer'), 0)`,
        totalStatementPayments: sql<string>`COALESCE(SUM(${transactions.amountCents}) FILTER (WHERE ${transactions.type} = 'statement_payment'), 0)`,
      })
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(whereClause);

    const totalItems = Number(aggregateRow?.totalItems ?? 0);
    const totalPages = totalItems === 0 ? 1 : Math.ceil(totalItems / q.pageSize);
    const offset = (q.page - 1) * q.pageSize;

    const rows = await db
      .select(TRANSACTION_WITH_CARD_SELECT)
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(whereClause)
      .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt), desc(transactions.id))
      .limit(q.pageSize)
      .offset(offset);

    const totalIncomeCents = Number(aggregateRow?.totalIncome ?? 0);
    const grossExpenseCents = Number(aggregateRow?.totalExpense ?? 0);

    // Fetch adjustment sums for the returned page AND total filtered expense adjustments for accurate net summary.
    const pageTxIds = rows.map((r) => r.id);
    const adjustmentsByTxId = new Map<string, { refunded: number; reimbursed: number }>();
    if (pageTxIds.length > 0) {
      const adjRows = await db
        .select({
          originalTransactionId: expenseAdjustments.originalTransactionId,
          refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
          reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
        })
        .from(expenseAdjustments)
        .where(
          and(
            eq(expenseAdjustments.ownerUserId, actorUserId),
            inArray(expenseAdjustments.originalTransactionId, pageTxIds),
          ),
        )
        .groupBy(expenseAdjustments.originalTransactionId);

      for (const adj of adjRows) {
        adjustmentsByTxId.set(adj.originalTransactionId, {
          refunded: Number(adj.refunded),
          reimbursed: Number(adj.reimbursed),
        });
      }
    }

    const [totalAdjRow] = await db
      .select({
        totalAdjustments: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}), 0)`,
      })
      .from(expenseAdjustments)
      .innerJoin(transactions, eq(expenseAdjustments.originalTransactionId, transactions.id))
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(whereClause);

    const totalExpenseCents = Math.max(
      0,
      grossExpenseCents - Number(totalAdjRow?.totalAdjustments ?? 0),
    );

    const response: TransactionListResponse = {
      transactions: rows.map((row) => {
        const dto = toTransactionDto(row);
        const adj = adjustmentsByTxId.get(row.id);
        const refundedAmountCents = adj?.refunded ?? 0;
        const reimbursedAmountCents = adj?.reimbursed ?? 0;
        return {
          ...dto,
          refundedAmountCents,
          reimbursedAmountCents,
          netAmountCents: Math.max(0, dto.amountCents - refundedAmountCents - reimbursedAmountCents),
        };
      }),
      pagination: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
      },
      summary: {
        totalIncomeCents,
        totalExpenseCents,
        netBalanceCents: totalIncomeCents - totalExpenseCents,
        totalTransfersCents: Number(aggregateRow?.totalTransfers ?? 0),
        totalStatementPaymentsCents: Number(aggregateRow?.totalStatementPayments ?? 0),
      },
    };

    return reply.status(200).send(response);
  });

  app.get('/transactions/:id', authGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const [row] = await db
      .select(TRANSACTION_WITH_CARD_SELECT)
      .from(transactions)
      .leftJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.id, params.data.id),
          eq(transactions.ownerUserId, request.authUser!.id),
          isNull(transactions.cancelledAt),
        ),
      )
      .limit(1);

    if (!row) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const dto = toTransactionDto(row);
    if (dto.type === 'expense') {
      const [adjRow] = await db
        .select({
          refunded: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
          reimbursed: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
        })
        .from(expenseAdjustments)
        .where(
          and(
            eq(expenseAdjustments.originalTransactionId, row.id),
            eq(expenseAdjustments.ownerUserId, request.authUser!.id),
          ),
        );
      const refundedAmountCents = Number(adjRow?.refunded ?? 0);
      const reimbursedAmountCents = Number(adjRow?.reimbursed ?? 0);
      return reply.status(200).send({
        transaction: {
          ...dto,
          refundedAmountCents,
          reimbursedAmountCents,
          netAmountCents: Math.max(0, dto.amountCents - refundedAmountCents - reimbursedAmountCents),
        },
      });
    }

    return reply.status(200).send({ transaction: dto });
  });

  app.post('/transactions', mutationGuard, async (request, reply) => {
    const parsed = createTransactionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Dados da transação inválidos.' });
    }

    const actorUserId = request.authUser!.id;

    try {
      const created = await db.transaction(async (tx) => {
        const resolved = await resolveAndValidateTransactionInput(tx, actorUserId, {
          type: parsed.data.type,
          description: parsed.data.description,
          amountCents: parsed.data.amountCents,
          occurredOn: parsed.data.occurredOn,
          financialAccountId: parsed.data.financialAccountId ?? null,
          destinationFinancialAccountId: parsed.data.destinationFinancialAccountId ?? null,
          creditCardId: parsed.data.creditCardId ?? null,
          statementId: parsed.data.statementId ?? null,
          categoryId: parsed.data.categoryId ?? null,
        });

        const [inserted] = await tx
          .insert(transactions)
          .values({
            ownerUserId: actorUserId,
            ...resolved.fields,
          })
          .returning();

        if (resolved.fields.statementId) {
          await reconcileStatementStatus(tx, resolved.fields.statementId, actorUserId);
        }

        return {
          ...inserted!,
          creditCardId: resolved.creditCardId,
        };
      });

      return reply.status(201).send({ transaction: toTransactionDto(created) });
    } catch (error) {
      if (error instanceof LedgerHttpError) {
        return reply.status(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.patch('/transactions/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const parsed = updateTransactionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Dados da transação inválidos.' });
    }

    const actorUserId = request.authUser!.id;

    try {
      const updated = await db.transaction(async (tx) => {
        // Lock transaction row FOR UPDATE to serialize against concurrent shared edits or cancellations.
        const lockedRow = await tx.execute<{ id: string }>(
          sql`SELECT id FROM transactions WHERE id = ${params.data.id} AND owner_user_id = ${actorUserId} FOR UPDATE`,
        );
        if (lockedRow.rows.length === 0) {
          throw new LedgerHttpError(404, 'Transação não encontrada.');
        }

        const [existing] = await tx
          .select({
            ...TRANSACTION_WITH_CARD_SELECT,
            cancelledAt: transactions.cancelledAt,
          })
          .from(transactions)
          .leftJoin(statements, eq(transactions.statementId, statements.id))
          .where(
            and(eq(transactions.id, params.data.id), eq(transactions.ownerUserId, actorUserId)),
          )
          .limit(1);

        if (!existing) {
          throw new LedgerHttpError(404, 'Transação não encontrada.');
        }

        if (existing.cancelledAt !== null) {
          throw new LedgerHttpError(
            409,
            'Esta transação compartilhada foi cancelada e não pode ser editada.',
          );
        }

        if (existing.installmentPurchaseId) {
          const forbiddenStructuralEdit =
            (parsed.data.type !== undefined && parsed.data.type !== existing.type) ||
            (parsed.data.amountCents !== undefined &&
              parsed.data.amountCents !== existing.amountCents) ||
            (parsed.data.occurredOn !== undefined &&
              parsed.data.occurredOn !== existing.occurredOn) ||
            (parsed.data.financialAccountId !== undefined &&
              parsed.data.financialAccountId !== null) ||
            (parsed.data.destinationFinancialAccountId !== undefined &&
              parsed.data.destinationFinancialAccountId !== null) ||
            (parsed.data.creditCardId !== undefined &&
              parsed.data.creditCardId !== existing.creditCardId) ||
            (parsed.data.statementId !== undefined &&
              parsed.data.statementId !== existing.statementId);

          if (forbiddenStructuralEdit) {
            throw new LedgerHttpError(
              400,
              'Para preservar a soma exata das parcelas, apenas descrição e categoria podem ser alteradas em uma parcela. Para mudar valor, data ou cartão, exclua e cadastre novamente a compra parcelada.',
            );
          }
        }

        if (existing.splitRule !== null) {
          const forbiddenSharedEdit =
            (parsed.data.type !== undefined && parsed.data.type !== existing.type) ||
            (parsed.data.amountCents !== undefined &&
              parsed.data.amountCents !== existing.amountCents);

          if (forbiddenSharedEdit) {
            throw new LedgerHttpError(
              409,
              'Esta transação está compartilhada. Para preservar a soma exata das cotas, não altere tipo ou valor total por aqui; utilize a tela de Transações Compartilhadas.',
            );
          }
        }

        const nextType = (parsed.data.type ?? existing.type) as TransactionType;
        const mergedLinks = mergePatchTransactionLinks(
          {
            type: existing.type as TransactionType,
            occurredOn: existing.occurredOn,
            financialAccountId: existing.financialAccountId,
            destinationFinancialAccountId: existing.destinationFinancialAccountId,
            creditCardId: existing.creditCardId,
            statementId: existing.statementId,
            categoryId: existing.categoryId,
          },
          parsed.data,
        );

        const resolved = await resolveAndValidateTransactionInput(tx, actorUserId, {
          type: nextType,
          description: parsed.data.description ?? existing.description,
          amountCents: parsed.data.amountCents ?? existing.amountCents,
          occurredOn: parsed.data.occurredOn ?? existing.occurredOn,
          ...mergedLinks,
        });

        const [adjSumRow] = await tx
          .select({
            totalAdjusted: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}), 0)`,
          })
          .from(expenseAdjustments)
          .where(
            and(
              eq(expenseAdjustments.originalTransactionId, existing.id),
              eq(expenseAdjustments.ownerUserId, actorUserId),
            ),
          );
        const totalAdjustedCents = Number(adjSumRow?.totalAdjusted ?? 0);
        if (totalAdjustedCents > 0) {
          if (nextType !== 'expense') {
            throw new LedgerHttpError(
              409,
              'Não é possível alterar o tipo de uma despesa que já possui estornos ou reembolsos vinculados.',
            );
          }
          if (resolved.fields.amountCents < totalAdjustedCents) {
            throw new LedgerHttpError(
              409,
              'O valor da despesa não pode ser reduzido abaixo do total já estornado ou reembolsado.',
            );
          }
        }

        const now = new Date();
        const [saved] = await tx
          .update(transactions)
          .set({
            ...resolved.fields,
            updatedAt: now,
          })
          .where(
            and(eq(transactions.id, params.data.id), eq(transactions.ownerUserId, actorUserId)),
          )
          .returning();

        // Keep Owner's Transaction Share category synced when editing a shared transaction here.
        if (existing.splitRule !== null && resolved.fields.categoryId !== existing.categoryId) {
          await tx
            .update(transactionShares)
            .set({
              categoryId: resolved.fields.categoryId,
              updatedAt: now,
            })
            .where(
              and(
                eq(transactionShares.transactionId, existing.id),
                eq(transactionShares.ownerUserId, actorUserId),
                eq(transactionShares.role, 'owner'),
              ),
            );
        }

        if (existing.splitRule !== null || existing.importedDocumentId !== null) {
          const auditChanges: StoredAuditChanges = {};
          if (resolved.fields.description !== existing.description) {
            auditChanges.description = {
              before: existing.description,
              after: resolved.fields.description,
            };
          }
          if (resolved.fields.occurredOn !== existing.occurredOn) {
            auditChanges.occurredOn = {
              before: existing.occurredOn,
              after: resolved.fields.occurredOn,
            };
          }
          if (resolved.fields.amountCents !== Number(existing.amountCents)) {
            auditChanges.totalAmountCents = {
              before: Number(existing.amountCents),
              after: resolved.fields.amountCents,
            };
          }
          const ownerPrivateChanges: NonNullable<StoredAuditChanges['ownerPrivate']> = {};
          if (resolved.fields.categoryId !== existing.categoryId) {
            ownerPrivateChanges.categoryId = {
              before: existing.categoryId,
              after: resolved.fields.categoryId,
            };
          }
          if (resolved.fields.financialAccountId !== existing.financialAccountId) {
            ownerPrivateChanges.financialAccountId = {
              before: existing.financialAccountId,
              after: resolved.fields.financialAccountId,
            };
          }
          if (resolved.fields.statementId !== existing.statementId) {
            ownerPrivateChanges.statementId = {
              before: existing.statementId,
              after: resolved.fields.statementId,
            };
          }
          if (Object.keys(ownerPrivateChanges).length > 0) {
            auditChanges.ownerPrivate = ownerPrivateChanges;
          }
          if (Object.keys(auditChanges).length > 0) {
            await recordAuditEntry(tx, {
              entityType: 'transaction',
              entityId: existing.id,
              transactionId: existing.id,
              actorUserId,
              action:
                existing.splitRule !== null
                  ? 'shared_updated'
                  : 'imported_transaction_updated',
              changes: auditChanges,
            });
          }
        }

        const affectedStatements = new Set<string>();
        if (existing.statementId) affectedStatements.add(existing.statementId);
        if (resolved.fields.statementId) affectedStatements.add(resolved.fields.statementId);

        for (const stmtId of affectedStatements) {
          await reconcileStatementStatus(tx, stmtId, actorUserId);
        }

        return {
          ...saved!,
          creditCardId: resolved.creditCardId,
        };
      });

      return reply.status(200).send({ transaction: toTransactionDto(updated) });
    } catch (error) {
      if (error instanceof LedgerHttpError) {
        return reply.status(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.delete('/transactions/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    const actorUserId = request.authUser!.id;

    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: transactions.id,
          statementId: transactions.statementId,
          installmentPurchaseId: transactions.installmentPurchaseId,
          splitRule: transactions.splitRule,
          cancelledAt: transactions.cancelledAt,
        })
        .from(transactions)
        .where(
          and(eq(transactions.id, params.data.id), eq(transactions.ownerUserId, actorUserId)),
        )
        .for('update')
        .limit(1);

      if (!existing) {
        return { kind: 'not_found' as const };
      }

      if (existing.installmentPurchaseId) {
        return { kind: 'installment_protected' as const };
      }

      if (existing.splitRule !== null) {
        if (existing.cancelledAt !== null) {
          return { kind: 'shared_cancelled_protected' as const };
        }
        const acceptedGuestShares = await tx
          .select({ id: transactionShares.id })
          .from(transactionShares)
          .where(
            and(
              eq(transactionShares.transactionId, existing.id),
              inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
              sql`${transactionShares.role} <> 'owner'`,
            ),
          )
          .limit(1);

        if (acceptedGuestShares.length > 0) {
          return { kind: 'shared_accepted_protected' as const };
        }
      }

      const adjStatements = await tx
        .select({ statementId: expenseAdjustments.statementId })
        .from(expenseAdjustments)
        .where(
          and(
            eq(expenseAdjustments.originalTransactionId, existing.id),
            eq(expenseAdjustments.ownerUserId, actorUserId),
          ),
        );

      await tx
        .delete(transactions)
        .where(
          and(eq(transactions.id, params.data.id), eq(transactions.ownerUserId, actorUserId)),
        );

      const affectedStatementIds = new Set<string>();
      if (existing.statementId) affectedStatementIds.add(existing.statementId);
      for (const adj of adjStatements) {
        if (adj.statementId) affectedStatementIds.add(adj.statementId);
      }
      for (const stmtId of affectedStatementIds) {
        await reconcileStatementStatus(tx, stmtId, actorUserId);
      }

      return { kind: 'deleted' as const };
    });

    if (outcome.kind === 'not_found') {
      return reply.status(404).send({ error: 'Transação não encontrada.' });
    }

    if (outcome.kind === 'installment_protected') {
      return reply.status(400).send({
        error:
          'Não é possível excluir uma parcela isoladamente. Abra os detalhes da compra parcelada para excluí-la por completo.',
      });
    }

    if (outcome.kind === 'shared_accepted_protected') {
      return reply.status(409).send({
        error:
          'Transações compartilhadas já aceitas não podem ser excluídas diretamente. Utilize o cancelamento na tela de Compartilhadas para preservar o histórico e acertos.',
      });
    }

    if (outcome.kind === 'shared_cancelled_protected') {
      return reply.status(409).send({
        error:
          'Esta transação compartilhada já foi cancelada e permanece registrada para preservação do histórico e acertos.',
      });
    }

    return reply.status(204).send();
  });
}
