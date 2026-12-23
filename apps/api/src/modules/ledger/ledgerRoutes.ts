import {
  BANK_CODES,
  CARD_BRANDS,
  FINANCIAL_ACCOUNT_TYPES,
  type BankCode,
  type CardBrand,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type FinancialAccountType,
  type StatementDto,
  type StatementStatus,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import {
  categories,
  creditCards,
  financialAccounts,
  statements,
  type CategoryRecord,
  type CreditCardRecord,
  type FinancialAccountRecord,
  type StatementRecord,
} from '../../db/schema.js';
import { normalizeCategoryName } from './defaultCategories.js';
import { resolveStatementCycleForDate } from './statementCycle.js';

export interface LedgerRoutesOptions {
  db: DatabaseClient['db'];
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  requireCsrf: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const uuidParamSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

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
});

function toAccountDto(row: FinancialAccountRecord): FinancialAccountDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type as FinancialAccountType,
    bankCode: row.bankCode as BankCode,
    branchNumber: row.branchNumber,
    accountNumber: row.accountNumber,
    accountDigit: row.accountDigit,
    initialBalanceCents: row.initialBalanceCents,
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

function toStatementDto(row: StatementRecord): StatementDto {
  return {
    id: row.id,
    creditCardId: row.creditCardId,
    referenceYear: row.referenceYear,
    referenceMonth: row.referenceMonth,
    closingDate: row.closingDate,
    dueDate: row.dueDate,
    status: row.status as StatementStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCategoryDto(row: CategoryRecord): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.isDefault,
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

  // --- Financial Accounts ---
  app.get('/financial-accounts', authGuard, async (request, reply) => {
    const rows = await db
      .select()
      .from(financialAccounts)
      .where(eq(financialAccounts.ownerUserId, request.authUser!.id))
      .orderBy(asc(financialAccounts.createdAt));

    return reply.status(200).send({ accounts: rows.map(toAccountDto) });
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

    return reply.status(200).send({ account: toAccountDto(updated) });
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

    return reply.status(200).send({ account: toAccountDto(updated) });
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

    return reply.status(200).send({ account: toAccountDto(updated) });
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

    const todayIso = new Date().toISOString().slice(0, 10);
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

    return reply.status(200).send({ statements: rows.map(toStatementDto) });
  });

  // --- Categories ---
  app.get('/categories', authGuard, async (request, reply) => {
    const rows = await db
      .select()
      .from(categories)
      .where(eq(categories.ownerUserId, request.authUser!.id))
      .orderBy(asc(categories.name));

    return reply.status(200).send({ categories: rows.map(toCategoryDto) });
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

      return reply.status(200).send({ category: toCategoryDto(updated) });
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

    return reply.status(200).send({ category: toCategoryDto(updated) });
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

      return reply.status(200).send({ category: toCategoryDto(updated) });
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
      return reply.status(400).send({ error: 'Parâmetro de categoria substituta inválido.' });
    }

    const replacementId = query.data.replacementCategoryId;
    if (replacementId) {
      if (replacementId === params.data.id) {
        return reply
          .status(400)
          .send({ error: 'A categoria substituta deve ser diferente da categoria excluída.' });
      }

      const [replacement] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(eq(categories.id, replacementId), eq(categories.ownerUserId, request.authUser!.id)),
        )
        .limit(1);

      if (!replacement) {
        return reply.status(404).send({ error: 'Categoria substituta não encontrada.' });
      }
    }

    const [deleted] = await db
      .delete(categories)
      .where(
        and(eq(categories.id, params.data.id), eq(categories.ownerUserId, request.authUser!.id)),
      )
      .returning({ id: categories.id });

    if (!deleted) {
      return reply.status(404).send({ error: 'Categoria não encontrada.' });
    }

    return reply.status(204).send();
  });
}
