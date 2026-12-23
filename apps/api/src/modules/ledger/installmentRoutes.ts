import {
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  splitInstallmentCents,
  type InstallmentItemDto,
  type InstallmentPurchaseDetailResponse,
  type InstallmentPurchaseDto,
  type StatementStatus,
} from '@bianchi-finance/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  expenseAdjustments,
  installmentPurchases,
  statements,
  transactionShares,
  transactions,
  type InstallmentPurchaseRecord,
} from '../../db/schema.js';
import {
  LedgerHttpError,
  assertCategoryOwned,
  assertCreditCardOwned,
  ensureStatementsForCycles,
  reconcileStatementsStatuses,
  uuidParamSchema,
  type LedgerRoutesOptions,
} from './ledgerService.js';
import { isValidIsoCalendarDate, resolveInstallmentSchedule } from './statementCycle.js';

const MAX_STATEMENT_REFERENCE_YEAR = 2100;

const createInstallmentPurchaseSchema = z.object({
  description: z.string().trim().min(1, 'Informe a descrição da compra parcelada.').max(200),
  totalAmountCents: z
    .number()
    .int('O valor total deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor total deve ser maior que zero.'),
  totalInstallments: z
    .number()
    .int('O número de parcelas deve ser um número inteiro.')
    .min(MIN_INSTALLMENTS, `O parcelamento exige ao menos ${MIN_INSTALLMENTS} parcelas.`)
    .max(MAX_INSTALLMENTS, `O número máximo de parcelas é ${MAX_INSTALLMENTS}.`),
  purchaseDate: z
    .string()
    .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' }),
  creditCardId: z.string().uuid('Cartão de crédito inválido.'),
  categoryId: z.string().uuid('Categoria inválida.').nullable().optional(),
});

function toInstallmentPurchaseDto(row: InstallmentPurchaseRecord): InstallmentPurchaseDto {
  return {
    id: row.id,
    creditCardId: row.creditCardId,
    categoryId: row.categoryId,
    description: row.description,
    totalAmountCents: row.totalAmountCents,
    totalInstallments: row.totalInstallments,
    currencyCode: row.currencyCode,
    purchaseDate: row.purchaseDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function registerInstallmentRoutes(
  app: FastifyInstance,
  options: LedgerRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;
  const authGuard = { preHandler: [requireAuth] };
  const mutationGuard = { preHandler: [requireAuth, requireCsrf] };

  app.get('/installment-purchases/:id', authGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Compra parcelada não encontrada.' });
    }

    const actorUserId = request.authUser!.id;
    const [purchase] = await db
      .select()
      .from(installmentPurchases)
      .where(
        and(
          eq(installmentPurchases.id, params.data.id),
          eq(installmentPurchases.ownerUserId, actorUserId),
        ),
      )
      .limit(1);

    if (!purchase) {
      return reply.status(404).send({ error: 'Compra parcelada não encontrada.' });
    }

    const installmentRows = await db
      .select({
        transactionId: transactions.id,
        installmentNumber: transactions.installmentNumber,
        totalInstallments: transactions.totalInstallments,
        amountCents: transactions.amountCents,
        occurredOn: transactions.occurredOn,
        statementId: statements.id,
        referenceYear: statements.referenceYear,
        referenceMonth: statements.referenceMonth,
        closingDate: statements.closingDate,
        dueDate: statements.dueDate,
        statementStatus: statements.status,
      })
      .from(transactions)
      .innerJoin(statements, eq(transactions.statementId, statements.id))
      .where(
        and(
          eq(transactions.ownerUserId, actorUserId),
          eq(transactions.installmentPurchaseId, purchase.id),
        ),
      )
      .orderBy(asc(transactions.installmentNumber));

    const installments: InstallmentItemDto[] = installmentRows.map((row) => ({
      transactionId: row.transactionId,
      installmentNumber: row.installmentNumber!,
      totalInstallments: row.totalInstallments!,
      amountCents: row.amountCents,
      occurredOn: row.occurredOn,
      statementId: row.statementId,
      referenceYear: row.referenceYear,
      referenceMonth: row.referenceMonth,
      closingDate: row.closingDate,
      dueDate: row.dueDate,
      statementStatus: row.statementStatus as StatementStatus,
    }));

    const response: InstallmentPurchaseDetailResponse = {
      installmentPurchase: toInstallmentPurchaseDto(purchase),
      installments,
    };

    return reply.status(200).send(response);
  });

  app.post('/installment-purchases', mutationGuard, async (request, reply) => {
    const parsed = createInstallmentPurchaseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Dados da compra parcelada inválidos.' });
    }

    const { description, totalAmountCents, totalInstallments, purchaseDate, creditCardId } =
      parsed.data;
    const categoryId = parsed.data.categoryId ?? null;

    if (totalAmountCents < totalInstallments) {
      return reply.status(400).send({
        error: 'O valor total deve ser suficiente para gerar ao menos R$ 0,01 por parcela.',
      });
    }

    const actorUserId = request.authUser!.id;

    try {
      const created = await db.transaction(async (tx) => {
        const card = await assertCreditCardOwned(tx, creditCardId, actorUserId);

        if (categoryId) {
          await assertCategoryOwned(tx, categoryId, actorUserId);
        }

        const schedule = resolveInstallmentSchedule(
          purchaseDate,
          card.closingDay,
          card.dueDay,
          totalInstallments,
        );
        const lastScheduleEntry = schedule[schedule.length - 1]!;
        if (lastScheduleEntry.statementCycle.referenceYear > MAX_STATEMENT_REFERENCE_YEAR) {
          throw new LedgerHttpError(
            400,
            `O parcelamento ultrapassa o ano máximo suportado (${MAX_STATEMENT_REFERENCE_YEAR}).`,
          );
        }

        const [purchase] = await tx
          .insert(installmentPurchases)
          .values({
            ownerUserId: actorUserId,
            creditCardId: card.id,
            categoryId,
            description,
            totalAmountCents,
            totalInstallments,
            purchaseDate,
          })
          .returning();

        const amounts = splitInstallmentCents(totalAmountCents, totalInstallments);
        const resolvedStatements = await ensureStatementsForCycles(
          tx,
          card.id,
          actorUserId,
          schedule.map((entry) => entry.statementCycle),
        );

        const insertedTransactions = await tx
          .insert(transactions)
          .values(
            schedule.map((entry, index) => ({
              ownerUserId: actorUserId,
              type: 'expense' as const,
              description,
              amountCents: amounts[index]!,
              occurredOn: entry.occurredOn,
              financialAccountId: null,
              destinationFinancialAccountId: null,
              statementId: resolvedStatements[index]!.id,
              categoryId,
              installmentPurchaseId: purchase!.id,
              installmentNumber: entry.installmentNumber,
              totalInstallments,
            })),
          )
          .returning();

        const statusById = await reconcileStatementsStatuses(
          tx,
          resolvedStatements.map((s) => s.id),
          actorUserId,
        );

        const installments: InstallmentItemDto[] = insertedTransactions.map((txRow, index) => {
          const stmt = resolvedStatements[index]!;
          return {
            transactionId: txRow.id,
            installmentNumber: txRow.installmentNumber!,
            totalInstallments: txRow.totalInstallments!,
            amountCents: txRow.amountCents,
            occurredOn: txRow.occurredOn,
            statementId: stmt.id,
            referenceYear: stmt.referenceYear,
            referenceMonth: stmt.referenceMonth,
            closingDate: stmt.closingDate,
            dueDate: stmt.dueDate,
            statementStatus: statusById.get(stmt.id) ?? 'open',
          };
        });

        return {
          installmentPurchase: toInstallmentPurchaseDto(purchase!),
          installments,
        };
      });

      return reply.status(201).send(created);
    } catch (error) {
      if (error instanceof LedgerHttpError) {
        return reply.status(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.delete('/installment-purchases/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Compra parcelada não encontrada.' });
    }

    const actorUserId = request.authUser!.id;

    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: installmentPurchases.id })
        .from(installmentPurchases)
        .where(
          and(
            eq(installmentPurchases.id, params.data.id),
            eq(installmentPurchases.ownerUserId, actorUserId),
          ),
        )
        .for('update')
        .limit(1);

      if (!existing) {
        return { kind: 'not_found' as const };
      }

      const affectedRows = await tx
        .select({
          id: transactions.id,
          statementId: transactions.statementId,
          splitRule: transactions.splitRule,
          cancelledAt: transactions.cancelledAt,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.ownerUserId, actorUserId),
            eq(transactions.installmentPurchaseId, existing.id),
          ),
        )
        .for('update');

      if (affectedRows.some((r) => r.cancelledAt !== null)) {
        return { kind: 'shared_protected' as const };
      }

      const sharedIds = affectedRows.filter((r) => r.splitRule !== null).map((r) => r.id);
      if (sharedIds.length > 0) {
        const acceptedGuestShares = await tx
          .select({ id: transactionShares.id })
          .from(transactionShares)
          .where(
            and(
              inArray(transactionShares.transactionId, sharedIds),
              inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
              sql`${transactionShares.role} <> 'owner'`,
            ),
          )
          .limit(1);

        if (acceptedGuestShares.length > 0) {
          return { kind: 'shared_protected' as const };
        }
      }

      const childIds = affectedRows.map((r) => r.id);
      const adjStatements =
        childIds.length > 0
          ? await tx
              .select({ statementId: expenseAdjustments.statementId })
              .from(expenseAdjustments)
              .where(
                and(
                  eq(expenseAdjustments.ownerUserId, actorUserId),
                  inArray(expenseAdjustments.originalTransactionId, childIds),
                ),
              )
          : [];

      if (childIds.length > 0) {
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.ownerUserId, actorUserId),
              inArray(transactions.id, childIds),
            ),
          );
      }

      await tx
        .delete(installmentPurchases)
        .where(
          and(
            eq(installmentPurchases.id, existing.id),
            eq(installmentPurchases.ownerUserId, actorUserId),
          ),
        );

      const affectedStatementIds = Array.from(
        new Set([
          ...affectedRows.map((r) => r.statementId).filter((id): id is string => id !== null),
          ...adjStatements.map((r) => r.statementId).filter((id): id is string => id !== null),
        ]),
      );
      await reconcileStatementsStatuses(tx, affectedStatementIds, actorUserId);

      return { kind: 'deleted' as const };
    });

    if (outcome.kind === 'not_found') {
      return reply.status(404).send({ error: 'Compra parcelada não encontrada.' });
    }

    if (outcome.kind === 'shared_protected') {
      return reply.status(409).send({
        error:
          'Esta compra parcelada possui parcelas compartilhadas já aceitas ou canceladas. Cancele as parcelas compartilhadas na tela de Compartilhadas para preservar histórico e acertos.',
      });
    }

    return reply.status(204).send();
  });
}
