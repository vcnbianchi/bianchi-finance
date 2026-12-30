import { describe, expect, it } from 'vitest';
import { accountListResponseSchema, createAccountBodySchema, updateAccountBodySchema } from './accounts.js';
import {
  authConfigResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  registerAccountResponseSchema,
  registerBodySchema,
} from './auth.js';
import { cardListResponseSchema, createCardBodySchema, updateCardBodySchema } from './cards.js';
import { categoryListResponseSchema, createCategoryBodySchema, deleteCategoryQuerySchema } from './categories.js';
import { healthResponseSchema } from './health.js';
import { statementListResponseSchema } from './statements.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const NOW_ISO = '2026-04-01T12:00:00.000Z';

describe('Core domain contracts (health, auth, accounts, cards, statements, categories)', () => {
  it('validates health responses and rejects unknown dependency status', () => {
    const valid = healthResponseSchema.safeParse({
      status: 'ok',
      service: 'bianchi-finance-api',
      timestamp: NOW_ISO,
      dependencies: { database: 'up', storage: 'up' },
    });
    expect(valid.success).toBe(true);

    const missingStorage = healthResponseSchema.safeParse({
      status: 'ok',
      service: 'bianchi-finance-api',
      timestamp: NOW_ISO,
      dependencies: { database: 'up' },
    });
    expect(missingStorage.success).toBe(false);

    const invalid = healthResponseSchema.safeParse({
      status: 'ok',
      service: 'other-service',
      timestamp: NOW_ISO,
      dependencies: { database: 'unknown', storage: 'up' },
    });
    expect(invalid.success).toBe(false);
  });

  it('validates auth input and output contracts', () => {
    const shortPassword = registerBodySchema.safeParse({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'short',
    });
    expect(shortPassword.success).toBe(false);

    expect(authConfigResponseSchema.parse({ registrationEnabled: false, emailDeliveryConfigured: true })).toEqual({
      registrationEnabled: false,
      emailDeliveryConfigured: true,
    });

    expect(
      authSessionResponseSchema.parse({
        user: {
          id: UUID_1,
          name: 'Ana',
          email: 'ana@example.com',
          timezone: 'America/Sao_Paulo',
          defaultCurrencyCode: 'BRL',
        },
        csrfToken: 'csrf-token',
      }).user.id,
    ).toBe(UUID_1);

    expect(
      authMeResponseSchema.parse({
        user: {
          id: UUID_1,
          name: 'Ana',
          email: 'ana@example.com',
          timezone: 'America/Sao_Paulo',
          defaultCurrencyCode: 'BRL',
        },
      }).user.email,
    ).toBe('ana@example.com');

    expect(
      registerAccountResponseSchema.safeParse({ message: 'Verifique seu e-mail', requiresEmailVerification: true })
        .success,
    ).toBe(true);
    expect(
      registerAccountResponseSchema.safeParse({ message: 'Verifique seu e-mail', requiresEmailVerification: false })
        .success,
    ).toBe(false);
  });

  it('applies defaults and empty-string normalization on account inputs and validates account list output', () => {
    const parsedCreate = createAccountBodySchema.parse({
      name: '  Conta Principal  ',
      type: 'checking',
      branchNumber: '   ',
    });
    expect(parsedCreate).toEqual({
      name: 'Conta Principal',
      type: 'checking',
      bankCode: 'other',
      branchNumber: null,
      initialBalanceCents: 0,
    });

    expect(updateAccountBodySchema.safeParse({}).success).toBe(false);

    const parsedList = accountListResponseSchema.parse({
      accounts: [
        {
          id: UUID_1,
          name: 'Conta Principal',
          type: 'checking',
          bankCode: 'itau',
          branchNumber: '1234',
          accountNumber: '56789',
          accountDigit: '0',
          initialBalanceCents: 10000,
          currentBalanceCents: 15000,
          currencyCode: 'BRL',
          archivedAt: null,
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
        },
      ],
    });
    expect(parsedList.accounts).toHaveLength(1);
  });

  it('validates card, statement, and category contracts', () => {
    const cardInput = createCardBodySchema.parse({
      name: 'Itaú Black',
      closingDay: 10,
      dueDay: 17,
    });
    expect(cardInput.brand).toBe('other');
    expect(updateCardBodySchema.safeParse({}).success).toBe(false);

    expect(
      cardListResponseSchema.parse({
        creditCards: [
          {
            id: UUID_1,
            name: 'Itaú Black',
            brand: 'mastercard',
            closingDay: 10,
            dueDay: 17,
            currencyCode: 'BRL',
            archivedAt: null,
            createdAt: NOW_ISO,
            updatedAt: NOW_ISO,
          },
        ],
      }).creditCards,
    ).toHaveLength(1);

    expect(
      statementListResponseSchema.parse({
        statements: [
          {
            id: UUID_2,
            creditCardId: UUID_1,
            referenceYear: 2026,
            referenceMonth: 4,
            closingDate: '2026-04-10',
            dueDate: '2026-04-17',
            status: 'open',
            currencyCode: 'BRL',
            totalExpensesCents: 50000,
            refundCreditsCents: 5000,
            paidAmountCents: 0,
            remainingBalanceCents: 45000,
            createdAt: NOW_ISO,
          },
        ],
      }).statements,
    ).toHaveLength(1);

    expect(createCategoryBodySchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(deleteCategoryQuerySchema.parse({ uncategorize: 'true' })).toEqual({ uncategorize: true });
    expect(
      categoryListResponseSchema.parse({
        categories: [
          {
            id: UUID_1,
            name: 'Alimentação',
            isDefault: true,
            transactionCount: 3,
            archivedAt: null,
            createdAt: NOW_ISO,
            updatedAt: NOW_ISO,
          },
        ],
      }).categories,
    ).toHaveLength(1);
  });
});
