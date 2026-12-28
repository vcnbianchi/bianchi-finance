import type {
  CategoryDto,
  CreditCardDto,
  DashboardResponse,
  FinancialAccountDto,
  ShareInvitationDto,
  TransactionDto,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Reporting Module — NestJS + Query Ports Dashboard Integration (Zero SQL Views)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE settlements, transaction_shares, expense_adjustments, audit_entries, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reconciles accounts, effective monthly summary (private + shared + adjustments), statements, categories, and participant balances without SQL views', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const checking = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Corrente',
          type: 'checking',
          bankCode: 'itau',
          initialBalanceCents: 100000,
        },
      })
    ).json().account as FinancialAccountDto;

    const savings = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Poupança',
          type: 'savings',
          bankCode: 'bb',
          initialBalanceCents: 50000,
        },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa Infinite', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const aliceCats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    const bobCats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: bob.cookie },
      })
    ).json().categories as CategoryDto[];

    const aliceFood = aliceCats.find((c) => c.name === 'Alimentação')!;
    const bobLeisure = bobCats.find((c) => c.name === 'Lazer')!;

    // 1. Income R$ 5.000,00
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
      },
    });

    // 2. Shared expense R$ 200,00 (Alice 100 / Bob 100) + proportional refund R$ 20,00 (Alice -10 / Bob -10)
    const sharedTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Compartilhado',
          amountCents: 20000,
          occurredOn: '2026-04-04',
          financialAccountId: checking.id,
          categoryId: aliceFood.id,
        },
      })
    ).json().transaction as TransactionDto;

    await app.inject({
      method: 'POST',
      url: `/transactions/${sharedTx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 10000,
        participants: [{ email: 'bob@example.com', role: 'editor', shareAmountCents: 10000 }],
      },
    });

    const bobInvites = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: bob.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    await app.inject({
      method: 'POST',
      url: `/share-invitations/${bobInvites[0]!.shareId}/accept`,
      headers: bob.mutationHeaders,
    });
    await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${sharedTx.id}/my-share`,
      headers: bob.mutationHeaders,
      payload: { categoryId: bobLeisure.id },
    });

    await app.inject({
      method: 'POST',
      url: `/transactions/${sharedTx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno parcial',
        amountCents: 2000,
        occurredOn: '2026-04-05',
        financialAccountId: checking.id,
      },
    });

    // 3. Card expense R$ 150,00 + Transfer R$ 1.000,00 + Statement payment R$ 100,00
    const cardTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Mercado Cartão',
          amountCents: 15000,
          occurredOn: '2026-04-06',
          creditCardId: card.id,
          categoryId: aliceFood.id,
        },
      })
    ).json().transaction as TransactionDto;

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Reserva',
        amountCents: 100000,
        occurredOn: '2026-04-07',
        financialAccountId: checking.id,
        destinationFinancialAccountId: savings.id,
      },
    });

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagamento parcial',
        amountCents: 10000,
        occurredOn: '2026-04-15',
        financialAccountId: checking.id,
        statementId: cardTx.statementId,
      },
    });

    // Query Alice's April 2026 dashboard
    const aliceDashRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: alice.cookie },
    });
    expect(aliceDashRes.statusCode).toBe(200);
    const aliceDash = aliceDashRes.json() as DashboardResponse;

    // Alice's effective expense = 9000 (her net shared share) + 15000 (card) = 24000
    expect(aliceDash.monthlySummary).toEqual({
      totalIncomeCents: 500000,
      totalExpenseCents: 24000,
      netBalanceCents: 476000,
    });
    expect(aliceDash.expensesByCategory).toEqual([
      {
        categoryId: aliceFood.id,
        categoryName: 'Alimentação',
        totalExpenseCents: 24000,
        transactionCount: 2,
      },
    ]);
    // Alice receivable from Bob = 9000
    expect(aliceDash.totalReceivableCents).toBe(9000);
    expect(aliceDash.totalPayableCents).toBe(0);
    expect(aliceDash.statements).toHaveLength(1);
    expect(aliceDash.statements[0]!.remainingBalanceCents).toBe(5000);

    // Query Bob's April 2026 dashboard -> sees ONLY his R$ 90,00 net share under Bob's private category "Lazer"
    const bobDashRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: bob.cookie },
    });
    expect(bobDashRes.statusCode).toBe(200);
    const bobDash = bobDashRes.json() as DashboardResponse;
    expect(bobDash.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 9000,
      netBalanceCents: -9000,
    });
    expect(bobDash.expensesByCategory).toEqual([
      {
        categoryId: bobLeisure.id,
        categoryName: 'Lazer',
        totalExpenseCents: 9000,
        transactionCount: 1,
      },
    ]);
    expect(bobDash.totalPayableCents).toBe(9000);

    // Validation check: partial query params fail with 400
    const badQuery = await app.inject({
      method: 'GET',
      url: '/dashboard?year=abc&month=4',
      headers: { cookie: alice.cookie },
    });
    expect(badQuery.statusCode).toBe(400);
    expect(badQuery.json().error).toBe('Ano de referência inválido.');

    await app.close();
  });
});
