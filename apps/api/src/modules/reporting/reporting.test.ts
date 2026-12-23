import type {
  CategoryDto,
  CreditCardDto,
  DashboardResponse,
  FinancialAccountDto,
  TransactionDto,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Basic Individual Dashboard — Reporting Views & Isolation (TASK-006)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reconciles accounts, consolidated balance, monthly summary with zero Transfer/Statement Payment distortion, installments, statements, and categories (CA-05)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    // Accounts: Checking (1000.00), Savings (500.00), and an Archived Account (excluded)
    const checking = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Corrente', type: 'checking', bankCode: 'itau', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const savings = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Poupança', type: 'savings', bankCode: 'bb', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const archivedAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Antiga', type: 'checking', initialBalanceCents: 999999 },
      })
    ).json().account as FinancialAccountDto;
    await app.inject({
      method: 'POST',
      url: `/financial-accounts/${archivedAcc.id}/archive`,
      headers: alice.mutationHeaders,
    });

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa Infinite', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const cats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    const salaryCat = cats.find((c) => c.name === 'Salário')!;
    const foodCat = cats.find((c) => c.name === 'Alimentação')!;
    const leisureCat = cats.find((c) => c.name === 'Lazer')!;

    // 1. Income R$ 5.000,00 in April
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'income',
        description: 'Salário Abril',
        amountCents: 500000,
        occurredOn: '2026-04-02',
        financialAccountId: checking.id,
        categoryId: salaryCat.id,
      },
    });

    // 2. Account Expense R$ 350,00 (Alimentação)
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Supermercado',
        amountCents: 35000,
        occurredOn: '2026-04-04',
        financialAccountId: checking.id,
        categoryId: foodCat.id,
      },
    });

    // 3. Card Expense R$ 150,00 (Alimentação -> Statement 04/2026)
    const cardExp = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Restaurante',
          amountCents: 15000,
          occurredOn: '2026-04-05',
          creditCardId: card.id,
          categoryId: foodCat.id,
        },
      })
    ).json().transaction as TransactionDto;
    const aprilStatementId = cardExp.statementId!;

    // 4. Uncategorized Account Expense R$ 80,00
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Gasto avulso',
        amountCents: 8000,
        occurredOn: '2026-04-06',
        financialAccountId: checking.id,
        categoryId: null,
      },
    });

    // 5. Installment Purchase R$ 100,00 in 3x (Lazer -> 3334 in Apr, 3333 in May, 3333 in Jun)
    await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: 'Ingresso Show',
        totalAmountCents: 10000,
        totalInstallments: 3,
        purchaseDate: '2026-04-08',
        creditCardId: card.id,
        categoryId: leisureCat.id,
      },
    });

    // 6. Transfer R$ 1.000,00 Checking -> Savings (must have ZERO impact on Income/Expense)
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Reserva mensal',
        amountCents: 100000,
        occurredOn: '2026-04-10',
        financialAccountId: checking.id,
        destinationFinancialAccountId: savings.id,
      },
    });

    // 7. Partial Statement Payment R$ 100,00 Checking -> April Statement (must have ZERO impact on Income/Expense)
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagamento parcial Visa',
        amountCents: 10000,
        occurredOn: '2026-04-15',
        financialAccountId: checking.id,
        statementId: aprilStatementId,
      },
    });

    // Query April 2026 Dashboard
    const aprilRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: alice.cookie },
    });
    expect(aprilRes.statusCode).toBe(200);
    const april = aprilRes.json() as DashboardResponse;

    expect(april.referenceYear).toBe(2026);
    expect(april.referenceMonth).toBe(4);
    expect(april.currencyCode).toBe('BRL');

    // Account balances: Checking = 100000 + 500000 - 35000 - 8000 - 100000 - 10000 = 447000; Savings = 150000
    expect(april.accounts).toHaveLength(2);
    expect(april.accounts.find((a) => a.id === checking.id)?.currentBalanceCents).toBe(447000);
    expect(april.accounts.find((a) => a.id === savings.id)?.currentBalanceCents).toBe(150000);
    expect(april.consolidatedBalanceCents).toBe(597000);

    // Monthly summary: Income = 500000, Expense = 35000 + 15000 + 8000 + 3334 = 61334 (ZERO from Transfer & Statement Payment)
    expect(april.monthlySummary).toEqual({
      totalIncomeCents: 500000,
      totalExpenseCents: 61334,
      netBalanceCents: 438666,
    });

    // Expenses by category sorted descending, including "Sem categoria"
    expect(april.expensesByCategory).toEqual([
      {
        categoryId: foodCat.id,
        categoryName: 'Alimentação',
        totalExpenseCents: 50000,
        transactionCount: 2,
      },
      {
        categoryId: null,
        categoryName: 'Sem categoria',
        totalExpenseCents: 8000,
        transactionCount: 1,
      },
      {
        categoryId: leisureCat.id,
        categoryName: 'Lazer',
        totalExpenseCents: 3334,
        transactionCount: 1,
      },
    ]);

    // April Statement: 15000 + 3334 = 18334 expenses, 10000 paid, 8334 remaining
    // Even if statements.status were stale as 'open' in DB, v_statement_summaries derives 'closed' dynamically because 2026-04-10 is in the past
    await pool.query(`UPDATE statements SET status = 'open' WHERE id = $1`, [aprilStatementId]);

    const aprilAfterStaleRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: alice.cookie },
    });
    const aprilAfterStale = aprilAfterStaleRes.json() as DashboardResponse;

    expect(aprilAfterStale.statements).toHaveLength(1);
    expect(aprilAfterStale.statements[0]?.statementId).toBe(aprilStatementId);
    expect(aprilAfterStale.statements[0]?.status).toBe('closed');
    expect(aprilAfterStale.statements[0]?.totalExpensesCents).toBe(18334);
    expect(aprilAfterStale.statements[0]?.paidAmountCents).toBe(10000);
    expect(aprilAfterStale.statements[0]?.remainingBalanceCents).toBe(8334);
    expect(aprilAfterStale.totalStatementsExpensesCents).toBe(18334);
    expect(aprilAfterStale.totalStatementsRemainingCents).toBe(8334);

    // Query May 2026 Dashboard -> contains ONLY installment 2/3 (3333)
    const mayRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=5',
      headers: { cookie: alice.cookie },
    });
    expect(mayRes.statusCode).toBe(200);
    const may = mayRes.json() as DashboardResponse;

    expect(may.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 3333,
      netBalanceCents: -3333,
    });
    expect(may.expensesByCategory).toEqual([
      {
        categoryId: leisureCat.id,
        categoryName: 'Lazer',
        totalExpenseCents: 3333,
        transactionCount: 1,
      },
    ]);
    expect(may.statements).toHaveLength(1);
    expect(may.statements[0]?.totalExpensesCents).toBe(3333);
    expect(may.statements[0]?.remainingBalanceCents).toBe(3333);

    await app.close();
  });

  it('enforces authentication, query validation, and strict user isolation (SEC-03)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });

    const unauth = await app.inject({ method: 'GET', url: '/dashboard' });
    expect(unauth.statusCode).toBe(401);

    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    // Invalid partial or out-of-range period params fail with 400
    const partialQuery = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026',
      headers: { cookie: alice.cookie },
    });
    expect(partialQuery.statusCode).toBe(400);

    const invalidMonth = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=13',
      headers: { cookie: alice.cookie },
    });
    expect(invalidMonth.statusCode).toBe(400);

    // Non-numeric query params must return pt-BR error (never raw Zod English NaN message)
    const nonNumericYear = await app.inject({
      method: 'GET',
      url: '/dashboard?year=abc&month=4',
      headers: { cookie: alice.cookie },
    });
    expect(nonNumericYear.statusCode).toBe(400);
    expect(nonNumericYear.json().error).toBe('Ano de referência inválido.');

    // Default current-month query succeeds
    const defaultRes = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: alice.cookie },
    });
    expect(defaultRes.statusCode).toBe(200);

    // Seed BOTH Alice and Bob with accounts, cards, statements, and overlapping category ("Alimentação") in 2026-04
    const aliceCats = (
      await app.inject({ method: 'GET', url: '/categories', headers: { cookie: alice.cookie } })
    ).json().categories as CategoryDto[];
    const bobCats = (
      await app.inject({ method: 'GET', url: '/categories', headers: { cookie: bob.cookie } })
    ).json().categories as CategoryDto[];
    const aliceFood = aliceCats.find((c) => c.name === 'Alimentação')!;
    const bobFood = bobCats.find((c) => c.name === 'Alimentação')!;

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Privada Alice', type: 'checking', initialBalanceCents: 250000 },
      })
    ).json().account as FinancialAccountDto;
    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Privada Bob', type: 'checking', initialBalanceCents: 90000 },
      })
    ).json().account as FinancialAccountDto;
    const bobCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: bob.mutationHeaders,
        payload: { name: 'Cartão Bob', brand: 'mastercard', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Gasto Privado Alice',
        amountCents: 40000,
        occurredOn: '2026-04-05',
        financialAccountId: aliceAcc.id,
        categoryId: aliceFood.id,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Cartão Privado Alice',
        amountCents: 15000,
        occurredOn: '2026-04-06',
        creditCardId: aliceCard.id,
        categoryId: aliceFood.id,
      },
    });

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: bob.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Gasto Privado Bob',
        amountCents: 7000,
        occurredOn: '2026-04-05',
        financialAccountId: bobAcc.id,
        categoryId: bobFood.id,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: bob.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Cartão Privado Bob',
        amountCents: 3000,
        occurredOn: '2026-04-06',
        creditCardId: bobCard.id,
        categoryId: bobFood.id,
      },
    });

    // Verify Bob sees ONLY his own figures across all 4 views (zero contamination from Alice)
    const bobRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: bob.cookie },
    });
    expect(bobRes.statusCode).toBe(200);
    const bobDash = bobRes.json() as DashboardResponse;

    expect(bobDash.consolidatedBalanceCents).toBe(83000);
    expect(bobDash.accounts).toHaveLength(1);
    expect(bobDash.accounts[0]?.id).toBe(bobAcc.id);
    expect(bobDash.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 10000,
      netBalanceCents: -10000,
    });
    expect(bobDash.expensesByCategory).toEqual([
      {
        categoryId: bobFood.id,
        categoryName: 'Alimentação',
        totalExpenseCents: 10000,
        transactionCount: 2,
      },
    ]);
    expect(bobDash.statements).toHaveLength(1);
    expect(bobDash.statements[0]?.creditCardId).toBe(bobCard.id);
    expect(bobDash.statements[0]?.totalExpensesCents).toBe(3000);
    expect(bobRes.body).not.toContain('Alice');

    // Verify Alice sees ONLY her own figures (zero contamination from Bob)
    const aliceRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: alice.cookie },
    });
    expect(aliceRes.statusCode).toBe(200);
    const aliceDash = aliceRes.json() as DashboardResponse;
    expect(aliceDash.consolidatedBalanceCents).toBe(210000);
    expect(aliceDash.monthlySummary.totalExpenseCents).toBe(55000);
    expect(aliceDash.statements).toHaveLength(1);
    expect(aliceDash.statements[0]?.totalExpensesCents).toBe(15000);
    expect(aliceRes.body).not.toContain('Bob');

    await app.close();
  });
});
