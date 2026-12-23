import {
  BANK_CODES,
  CARD_BRANDS,
  FINANCIAL_ACCOUNT_TYPES,
  getTodayIsoBrt,
  type BankCode,
  type CardBrand,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type FinancialAccountType,
  type StatementDto,
  type StatementStatus,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  categories,
  creditCards,
  financialAccounts,
  installmentPurchases,
  statements,
  transactionShares,
  transactions,
  type CategoryRecord,
  type CreditCardRecord,
  type FinancialAccountRecord,
  type StatementRecord,
} from '../../db/schema.js';
import { normalizeCategoryName } from './defaultCategories.js';
import { registerAdjustmentRoutes } from './adjustmentRoutes.js';
import { registerInstallmentRoutes } from './installmentRoutes.js';
import {
  getAccountBalancesMap,
  getCategoryTransactionCountsMap,
  getStatementTotalsMap,
  uuidParamSchema,
  type LedgerRoutesOptions,
  type StatementTotals,
} from './ledgerService.js';
import { resolveStatementCycleForDate } from './statementCycle.js';
import { registerTransactionRoutes } from './transactionRoutes.js';

const optionalShortText = z
  .string()
  .trim()
  .max(20)
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta.').max(100),
  type: z.enum(FINANCIAL_ACCOUNT_TYPES, {
    errorMap: () => ({ message: 'Tipo de conta inválido.' }),
  }),
  bankCode: z.enum(BANK_CODES).default('other'),
  branchNumber: optionalShortText,
  accountNumber: optionalShortText,
  accountDigit: optionalShortText,
  initialBalanceCents: z.number().int().safe().default(0),
});

const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da conta.').max(100).optional(),
    type: z.enum(FINANCIAL_ACCOUNT_TYPES).optional(),
    bankCode: z.enum(BANK_CODES).optional(),
    branchNumber: optionalShortText,
    accountNumber: optionalShortText,
    accountDigit: optionalShortText,
    initialBalanceCents: z.number().int().safe().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Informe ao menos um campo para atualizar.' });

const createCardSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100),
  brand: z.enum(CARD_BRANDS).default('other'),
  closingDay: z.number().int().min(1, 'Dia de fechamento inválido.').max(31),
  dueDay: z.number().int().min(1, 'Dia de vencimento inválido.').max(31),
});

const updateCardSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100).optional(),
    brand: z.enum(CARD_BRANDS).optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Informe ao menos um campo para atualizar.' });

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});

const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});

const deleteCategoryQuerySchema = z.object({
  replacementCategoryId: z.string().uuid().optional(),
  uncategorize: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

function toAccountDto(row: FinancialAccountRecord, currentBalanceCents?: number): FinancialAccountDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type as FinancialAccountType,
    bankCode: row.bankCode as BankCode,
    branchNumber: row.branchNumber,
    accountNumber: row.accountNumber,
    accountDigit: row.accountDigit,
    initialBalanceCents: row.initialBalanceCents,
    currentBalanceCents: currentBalanceCents ?? row.initialBalanceCents,
    currencyCode: row.currencyCode,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCreditCardDto(row: CreditCardRecord): CreditCardDto {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand as CardBrand,
    closingDay: row.closingDay,
    dueDay: row.dueDay,
    currencyCode: row.currencyCode,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toStatementDto(row: StatementRecord, totals?: StatementTotals): StatementDto {
  return {
    id: row.id,
    creditCardId: row.creditCardId,
    referenceYear: row.referenceYear,
    referenceMonth: row.referenceMonth,
    closingDate: row.closingDate,
    dueDate: row.dueDate,
    status: totals?.status ?? (row.status as StatementStatus),
    totalExpensesCents: totals?.totalExpensesCents ?? 0,
    refundCreditsCents: totals?.refundCreditsCents ?? 0,
    paidAmountCents: totals?.paidAmountCents ?? 0,
    remainingBalanceCents: totals?.remainingBalanceCents ?? 0,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCategoryDto(row: CategoryRecord, transactionCount = 0): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.isDefault,
    transactionCount,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const errObj = error as { code?: string; cause?: { code?: string } };
  return (errObj.code ?? errObj.cause?.code) === '23505';
}

export async function registerLedgerRoutes(
  app: FastifyInstance,
  options: LedgerRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;
  const authGuard = { preHandler: [requireAuth] };
  const mutationGuard = { preHandler: [requireAuth, requireCsrf] };

  async function sendAccountWithBalance(
    reply: FastifyReply,
    account: FinancialAccountRecord,
    ownerUserId: string,
  ) {
    const balances = await getAccountBalancesMap(db, ownerUserId, account.id);
    return reply
      .status(200)
      .send({ account: toAccountDto(account, balances.get(account.id)) });
  }

  async function sendCategoryWithCount(
    reply: FastifyReply,
    category: CategoryRecord,
    ownerUserId: string,
  ) {
    const counts = await getCategoryTransactionCountsMap(db, ownerUserId, category.id);
    return reply
      .status(200)
      .send({ category: toCategoryDto(category, counts.get(category.id) ?? 0) });
  }

  // --- Financial Accounts ---
  app.get('/financial-accounts', authGuard, async (request, reply) => {
    const actorUserId = request.authUser!.id;
    const [rows, balances] = await Promise.all([
      db
        .select()
        .from(financialAccounts)
        .where(eq(financialAccounts.ownerUserId, actorUserId))
        .orderBy(asc(financialAccounts.createdAt)),
      getAccountBalancesMap(db, actorUserId),
    ]);

    return reply
      .status(200)
      .send({ accounts: rows.map((row) => toAccountDto(row, balances.get(row.id))) });
  });

  app.post('/financial-accounts', mutationGuard, async (request, reply) => {
    const parsed = createAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    const [created] = await db
      .insert(financialAccounts)
      .values({
        ownerUserId: request.authUser!.id,
        name: parsed.data.name,
        type: parsed.data.type,
        bankCode: parsed.data.bankCode,
        branchNumber: parsed.data.branchNumber ?? null,
        accountNumber: parsed.data.accountNumber ?? null,
        accountDigit: parsed.data.accountDigit ?? null,
        initialBalanceCents: parsed.data.initialBalanceCents,
      })
      .returning();

    return reply.status(201).send({ account: toAccountDto(created!) });
  });

  app.patch('/financial-accounts/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    const parsed = updateAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    const [updated] = await db
      .update(financialAccounts)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.bankCode !== undefined ? { bankCode: parsed.data.bankCode } : {}),
        ...(parsed.data.branchNumber !== undefined ? { branchNumber: parsed.data.branchNumber } : {}),
        ...(parsed.data.accountNumber !== undefined
          ? { accountNumber: parsed.data.accountNumber }
          : {}),
        ...(parsed.data.accountDigit !== undefined ? { accountDigit: parsed.data.accountDigit } : {}),
        ...(parsed.data.initialBalanceCents !== undefined
          ? { initialBalanceCents: parsed.data.initialBalanceCents }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(financialAccounts.id, params.data.id),
          eq(financialAccounts.ownerUserId, request.authUser!.id),
        ),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    return sendAccountWithBalance(reply, updated, request.authUser!.id);
  });

  app.post('/financial-accounts/:id/archive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(financialAccounts)
      .set({ archivedAt: now, updatedAt: now })
      .where(
        and(
          eq(financialAccounts.id, params.data.id),
          eq(financialAccounts.ownerUserId, request.authUser!.id),
        ),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    return sendAccountWithBalance(reply, updated, request.authUser!.id);
  });

  app.post('/financial-accounts/:id/unarchive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    const [updated] = await db
      .update(financialAccounts)
      .set({ archivedAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(financialAccounts.id, params.data.id),
          eq(financialAccounts.ownerUserId, request.authUser!.id),
        ),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Conta financeira não encontrada.' });
    }

    return sendAccountWithBalance(reply, updated, request.authUser!.id);
  });

  // --- Credit Cards & Statements ---
  app.get('/credit-cards', authGuard, async (request, reply) => {
    const rows = await db
      .select()
      .from(creditCards)
      .where(eq(creditCards.ownerUserId, request.authUser!.id))
      .orderBy(asc(creditCards.createdAt));

    return reply.status(200).send({ creditCards: rows.map(toCreditCardDto) });
  });

  app.post('/credit-cards', mutationGuard, async (request, reply) => {
    const parsed = createCardSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    const todayIso = getTodayIsoBrt();
    const cycle = resolveStatementCycleForDate(
      todayIso,
      parsed.data.closingDay,
      parsed.data.dueDay,
    );

    const createdCard = await db.transaction(async (tx) => {
      const [card] = await tx
        .insert(creditCards)
        .values({
          ownerUserId: request.authUser!.id,
          name: parsed.data.name,
          brand: parsed.data.brand,
          closingDay: parsed.data.closingDay,
          dueDay: parsed.data.dueDay,
        })
        .returning();

      await tx.insert(statements).values({
        creditCardId: card!.id,
        ownerUserId: request.authUser!.id,
        referenceYear: cycle.referenceYear,
        referenceMonth: cycle.referenceMonth,
        closingDate: cycle.closingDate,
        dueDate: cycle.dueDate,
        status: 'open',
      });

      return card!;
    });

    return reply.status(201).send({ creditCard: toCreditCardDto(createdCard) });
  });

  app.patch('/credit-cards/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    const parsed = updateCardSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    const [updated] = await db
      .update(creditCards)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.brand !== undefined ? { brand: parsed.data.brand } : {}),
        ...(parsed.data.closingDay !== undefined ? { closingDay: parsed.data.closingDay } : {}),
        ...(parsed.data.dueDay !== undefined ? { dueDay: parsed.data.dueDay } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(creditCards.id, params.data.id), eq(creditCards.ownerUserId, request.authUser!.id)),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    return reply.status(200).send({ creditCard: toCreditCardDto(updated) });
  });

  app.post('/credit-cards/:id/archive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(creditCards)
      .set({ archivedAt: now, updatedAt: now })
      .where(
        and(eq(creditCards.id, params.data.id), eq(creditCards.ownerUserId, request.authUser!.id)),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    return reply.status(200).send({ creditCard: toCreditCardDto(updated) });
  });

  app.post('/credit-cards/:id/unarchive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    const [updated] = await db
      .update(creditCards)
      .set({ archivedAt: null, updatedAt: new Date() })
      .where(
        and(eq(creditCards.id, params.data.id), eq(creditCards.ownerUserId, request.authUser!.id)),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    return reply.status(200).send({ creditCard: toCreditCardDto(updated) });
  });

  app.get('/credit-cards/:id/statements', authGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    const [card] = await db
      .select({ id: creditCards.id })
      .from(creditCards)
      .where(
        and(eq(creditCards.id, params.data.id), eq(creditCards.ownerUserId, request.authUser!.id)),
      )
      .limit(1);

    if (!card) {
      return reply.status(404).send({ error: 'Cartão de crédito não encontrado.' });
    }

    const rows = await db
      .select()
      .from(statements)
      .where(
        and(
          eq(statements.creditCardId, card.id),
          eq(statements.ownerUserId, request.authUser!.id),
        ),
      )
      .orderBy(desc(statements.referenceYear), desc(statements.referenceMonth));

    const totalsMap = await getStatementTotalsMap(
      db,
      request.authUser!.id,
      rows.map((r) => r.id),
    );

    return reply
      .status(200)
      .send({ statements: rows.map((row) => toStatementDto(row, totalsMap.get(row.id))) });
  });

  // --- Categories ---
  app.get('/categories', authGuard, async (request, reply) => {
    const actorUserId = request.authUser!.id;
    const [rows, countsMap] = await Promise.all([
      db
        .select()
        .from(categories)
        .where(eq(categories.ownerUserId, actorUserId))
        .orderBy(asc(categories.name)),
      getCategoryTransactionCountsMap(db, actorUserId),
    ]);

    return reply
      .status(200)
      .send({ categories: rows.map((row) => toCategoryDto(row, countsMap.get(row.id) ?? 0)) });
  });

  app.post('/categories', mutationGuard, async (request, reply) => {
    const parsed = createCategorySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    try {
      const [created] = await db
        .insert(categories)
        .values({
          ownerUserId: request.authUser!.id,
          name: parsed.data.name,
          nameNormalized: normalizeCategoryName(parsed.data.name),
          isDefault: false,
        })
        .returning();

      return reply.status(201).send({ category: toCategoryDto(created!) });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        return reply.status(409).send({ error: 'Já existe uma categoria ativa com esse nome.' });
      }
      throw error;
    }
  });

  app.patch('/categories/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    const parsed = updateCategorySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }

    try {
      const [updated] = await db
        .update(categories)
        .set({
          name: parsed.data.name,
          nameNormalized: normalizeCategoryName(parsed.data.name),
          updatedAt: new Date(),
        })
        .where(
          and(eq(categories.id, params.data.id), eq(categories.ownerUserId, request.authUser!.id)),
        )
        .returning();

      if (!updated) {
        return reply.status(404).send({ error: 'Categoria não encontrada.' });
      }

      return sendCategoryWithCount(reply, updated, request.authUser!.id);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        return reply.status(409).send({ error: 'Já existe uma categoria ativa com esse nome.' });
      }
      throw error;
    }
  });

  app.post('/categories/:id/archive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(categories)
      .set({ archivedAt: now, updatedAt: now })
      .where(
        and(eq(categories.id, params.data.id), eq(categories.ownerUserId, request.authUser!.id)),
      )
      .returning();

    if (!updated) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    return sendCategoryWithCount(reply, updated, request.authUser!.id);
  });

  app.post('/categories/:id/unarchive', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    try {
      const [updated] = await db
        .update(categories)
        .set({ archivedAt: null, updatedAt: new Date() })
        .where(
          and(eq(categories.id, params.data.id), eq(categories.ownerUserId, request.authUser!.id)),
        )
        .returning();

      if (!updated) {
        return reply.status(404).send({ error: 'Categoria não encontrada.' });
      }

      return sendCategoryWithCount(reply, updated, request.authUser!.id);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        return reply
          .status(409)
          .send({ error: 'Já existe outra categoria ativa com esse mesmo nome.' });
      }
      throw error;
    }
  });

  app.delete('/categories/:id', mutationGuard, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    const query = deleteCategoryQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.status(400).send({ error: 'Parâmetros de exclusão de categoria inválidos.' });
    }

    const actorUserId = request.authUser!.id;
    const replacementId = query.data.replacementCategoryId;
    const uncategorize = query.data.uncategorize === true;

    if (replacementId && uncategorize) {
      return reply.status(400).send({
        error: 'Escolha reatribuir para outra categoria ou manter como "Sem categoria", não ambos.',
      });
    }

    if (replacementId && replacementId === params.data.id) {
      return reply
        .status(400)
        .send({ error: 'A categoria substituta deve ser diferente da categoria excluída.' });
    }

    const outcome = await db.transaction(async (tx) => {
      // Lock the category row to serialize concurrent FK inserts referencing it before counting/deleting.
      const [existingCategory] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, params.data.id), eq(categories.ownerUserId, actorUserId)))
        .for('update')
        .limit(1);

      if (!existingCategory) {
        return { kind: 'not_found' as const, error: 'Categoria não encontrada.' };
      }

      if (replacementId) {
        const [replacement] = await tx
          .select({ id: categories.id, archivedAt: categories.archivedAt })
          .from(categories)
          .where(and(eq(categories.id, replacementId), eq(categories.ownerUserId, actorUserId)))
          .limit(1);

        if (!replacement) {
          return { kind: 'not_found' as const, error: 'Categoria substituta não encontrada.' };
        }
        if (replacement.archivedAt !== null) {
          return {
            kind: 'invalid_replacement' as const,
            error: 'Escolha uma categoria substituta ativa (não arquivada).',
          };
        }
      }

      const [txUsage] = await tx
        .select({ count: sql<string>`COUNT(*)` })
        .from(transactions)
        .where(
          and(
            eq(transactions.ownerUserId, actorUserId),
            eq(transactions.categoryId, params.data.id),
          ),
        );

      const [shareUsage] = await tx
        .select({ count: sql<string>`COUNT(*)` })
        .from(transactionShares)
        .where(
          and(
            eq(transactionShares.participantUserId, actorUserId),
            eq(transactionShares.categoryId, params.data.id),
            ne(transactionShares.role, 'owner'),
          ),
        );

      const inUseCount = Number(txUsage?.count ?? 0) + Number(shareUsage?.count ?? 0);

      if (inUseCount > 0 && !replacementId && !uncategorize) {
        return {
          kind: 'in_use' as const,
          transactionCount: inUseCount,
        };
      }

      const now = new Date();
      if (Number(txUsage?.count ?? 0) > 0) {
        await tx
          .update(transactions)
          .set({
            categoryId: replacementId ?? null,
            updatedAt: now,
          })
          .where(
            and(
              eq(transactions.ownerUserId, actorUserId),
              eq(transactions.categoryId, params.data.id),
            ),
          );
      }

      // Always propagate replacement/uncategorize to installment_purchases and private transaction_shares.
      if (replacementId || uncategorize || inUseCount > 0) {
        await tx
          .update(installmentPurchases)
          .set({
            categoryId: replacementId ?? null,
            updatedAt: now,
          })
          .where(
            and(
              eq(installmentPurchases.ownerUserId, actorUserId),
              eq(installmentPurchases.categoryId, params.data.id),
            ),
          );

        await tx
          .update(transactionShares)
          .set({
            categoryId: replacementId ?? null,
            updatedAt: now,
          })
          .where(
            and(
              eq(transactionShares.participantUserId, actorUserId),
              eq(transactionShares.categoryId, params.data.id),
            ),
          );
      }

      await tx
        .delete(categories)
        .where(and(eq(categories.id, params.data.id), eq(categories.ownerUserId, actorUserId)));

      return { kind: 'deleted' as const };
    });

    if (outcome.kind === 'not_found') {
      return reply.status(404).send({ error: outcome.error });
    }

    if (outcome.kind === 'invalid_replacement') {
      return reply.status(400).send({ error: outcome.error });
    }

    if (outcome.kind === 'in_use') {
      return reply.status(409).send({
        error:
          'Esta categoria está em uso por transações. Escolha reatribuí-las para outra categoria ou mantê-las como "Sem categoria".',
        transactionCount: outcome.transactionCount,
      });
    }

    return reply.status(204).send();
  });

  await registerTransactionRoutes(app, options);
  await registerInstallmentRoutes(app, options);
  await registerAdjustmentRoutes(app, options);
}
