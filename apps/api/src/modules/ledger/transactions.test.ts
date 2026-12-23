import { Writable } from 'node:stream';
import type {
  CategoryDto,
  CreditCardDto,
  FinancialAccountDto,
  StatementDto,
  TransactionDto,
  TransactionListResponse,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const ORIGIN = TEST_ORIGIN;

describe('Manual Transactions, Balances, Category Reassignment, Filters & Isolation (TASK-004)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE transactions, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('updates account balances for Income/Expense and allocates Credit Card Expenses to the right Statement without changing bank balance (CA-02)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const accRes = await app.inject({
      method: 'POST',
      url: '/financial-accounts',
      headers: alice.mutationHeaders,
      payload: { name: 'Conta Corrente', type: 'checking', initialBalanceCents: 100000 },
    });
    const account = accRes.json().account as FinancialAccountDto;

    const cardRes = await app.inject({
      method: 'POST',
      url: '/credit-cards',
      headers: alice.mutationHeaders,
      payload: { name: 'Nubank', brand: 'mastercard', closingDay: 10, dueDay: 20 },
    });
    const card = cardRes.json().creditCard as CreditCardDto;

    const catsRes = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: alice.cookie },
    });
    const categories = catsRes.json().categories as CategoryDto[];
    const salaryCat = categories.find((c) => c.name === 'Salário')!;
    const foodCat = categories.find((c) => c.name === 'Alimentação')!;

    // Income +R$ 500,00 -> balance 150000
    const incomeRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'income',
        description: 'Salário mensal',
        amountCents: 50000,
        occurredOn: '2026-03-05',
        financialAccountId: account.id,
        categoryId: salaryCat.id,
      },
    });
    expect(incomeRes.statusCode).toBe(201);

    // Account Expense -R$ 125,50 -> balance 137450
    const accExpRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Supermercado Bairro',
        amountCents: 12550,
        occurredOn: '2026-03-06',
        financialAccountId: account.id,
        categoryId: foodCat.id,
      },
    });
    expect(accExpRes.statusCode).toBe(201);

    // Card Expense before closing day (08/03 <= 10/03) -> Statement 03/2026
    const cardExp1 = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Restaurante',
        amountCents: 20000,
        occurredOn: '2026-03-08',
        creditCardId: card.id,
        categoryId: foodCat.id,
      },
    });
    expect(cardExp1.statusCode).toBe(201);
    const cardTx1 = cardExp1.json().transaction as TransactionDto;
    expect(cardTx1.financialAccountId).toBeNull();
    expect(cardTx1.creditCardId).toBe(card.id);
    expect(cardTx1.statementId).toBeTruthy();

    // Card Expense after closing day (15/03 > 10/03) -> Statement 04/2026
    const cardExp2 = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Lanchonete',
        amountCents: 8000,
        occurredOn: '2026-03-15',
        creditCardId: card.id,
        categoryId: foodCat.id,
      },
    });
    expect(cardExp2.statusCode).toBe(201);
    const cardTx2 = cardExp2.json().transaction as TransactionDto;
    expect(cardTx2.statementId).not.toBe(cardTx1.statementId);

    // Verify account balance was NOT affected by card expenses
    const accountsAfter = await app.inject({
      method: 'GET',
      url: '/financial-accounts',
      headers: { cookie: alice.cookie },
    });
    const updatedAcc = (accountsAfter.json().accounts as FinancialAccountDto[])[0]!;
    expect(updatedAcc.initialBalanceCents).toBe(100000);
    expect(updatedAcc.currentBalanceCents).toBe(137450);

    // Verify statements received the exact amounts
    const stmtsRes = await app.inject({
      method: 'GET',
      url: `/credit-cards/${card.id}/statements`,
      headers: { cookie: alice.cookie },
    });
    const stmts = stmtsRes.json().statements as StatementDto[];
    const marchStmt = stmts.find((s) => s.referenceYear === 2026 && s.referenceMonth === 3);
    const aprilStmt = stmts.find((s) => s.referenceYear === 2026 && s.referenceMonth === 4);

    expect(marchStmt?.totalExpensesCents).toBe(20000);
    expect(marchStmt?.remainingBalanceCents).toBe(20000);
    expect(aprilStmt?.totalExpensesCents).toBe(8000);
    expect(aprilStmt?.remainingBalanceCents).toBe(8000);

    await app.close();
  });

  it('handles Transfer and Statement Payment with ZERO impact on Income and Expense totals (CA-02)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const accA = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta A', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const accB = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta B', type: 'savings', initialBalanceCents: 20000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa', brand: 'visa', closingDay: 25, dueDay: 5 },
      })
    ).json().creditCard as CreditCardDto;

    // Expense R$ 300,00 on card
    const cardExp = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Compra eletrônicos',
        amountCents: 30000,
        occurredOn: '2026-12-20',
        creditCardId: card.id,
      },
    });
    expect(cardExp.statusCode).toBe(201);
    const statementId = (cardExp.json().transaction as TransactionDto).statementId!;

    // Transfer R$ 250,00 from A to B
    const transferRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Reserva poupança',
        amountCents: 25000,
        occurredOn: '2026-12-21',
        financialAccountId: accA.id,
        destinationFinancialAccountId: accB.id,
      },
    });
    expect(transferRes.statusCode).toBe(201);

    // Partial Statement Payment R$ 100,00 from A
    const pay1Res = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagamento parcial fatura',
        amountCents: 10000,
        occurredOn: '2026-12-22',
        financialAccountId: accA.id,
        statementId,
      },
    });
    expect(pay1Res.statusCode).toBe(201);

    let stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    let targetStmt = stmts.find((s) => s.id === statementId)!;
    expect(targetStmt.totalExpensesCents).toBe(30000);
    expect(targetStmt.paidAmountCents).toBe(10000);
    expect(targetStmt.remainingBalanceCents).toBe(20000);
    expect(targetStmt.status).not.toBe('paid');

    // Remaining Statement Payment R$ 200,00 from A -> marks statement as paid
    const pay2Res = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Quitação fatura',
        amountCents: 20000,
        occurredOn: '2026-12-23',
        financialAccountId: accA.id,
        statementId,
      },
    });
    expect(pay2Res.statusCode).toBe(201);

    stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    targetStmt = stmts.find((s) => s.id === statementId)!;
    expect(targetStmt.paidAmountCents).toBe(30000);
    expect(targetStmt.remainingBalanceCents).toBe(0);
    expect(targetStmt.status).toBe('paid');

    // Verify account balances: A = 100000 - 25000 - 10000 - 20000 = 45000; B = 20000 + 25000 = 45000
    const accountsAfter = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accountsAfter.find((a) => a.id === accA.id)?.currentBalanceCents).toBe(45000);
    expect(accountsAfter.find((a) => a.id === accB.id)?.currentBalanceCents).toBe(45000);

    // Verify ZERO double counting in transaction summary
    const listRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    const listData = listRes.json() as TransactionListResponse;
    expect(listData.summary.totalIncomeCents).toBe(0);
    expect(listData.summary.totalExpenseCents).toBe(30000);
    expect(listData.summary.netBalanceCents).toBe(-30000);
    expect(listData.summary.totalTransfersCents).toBe(25000);
    expect(listData.summary.totalStatementPaymentsCents).toBe(30000);

    await app.close();
  });

  it('reconciles account balances and statement status deterministically across edits and deletions', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const accA = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta A', type: 'checking', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const accB = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta B', type: 'checking', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Elo', brand: 'elo', closingDay: 20, dueDay: 28 },
      })
    ).json().creditCard as CreditCardDto;

    // Create expense on account A (R$ 100,00)
    const expRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Farmácia',
        amountCents: 10000,
        occurredOn: '2026-12-10',
        financialAccountId: accA.id,
      },
    });
    const txId = (expRes.json().transaction as TransactionDto).id;

    // Edit: move expense from Account A to Account B and change amount to R$ 150,00
    const editToB = await app.inject({
      method: 'PATCH',
      url: `/transactions/${txId}`,
      headers: alice.mutationHeaders,
      payload: {
        financialAccountId: accB.id,
        amountCents: 15000,
      },
    });
    expect(editToB.statusCode).toBe(200);

    let accounts = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accounts.find((a) => a.id === accA.id)?.currentBalanceCents).toBe(50000);
    expect(accounts.find((a) => a.id === accB.id)?.currentBalanceCents).toBe(35000);

    // Edit: move expense from Account B to Credit Card
    const editToCard = await app.inject({
      method: 'PATCH',
      url: `/transactions/${txId}`,
      headers: alice.mutationHeaders,
      payload: {
        creditCardId: card.id,
      },
    });
    expect(editToCard.statusCode).toBe(200);
    const stmtId = (editToCard.json().transaction as TransactionDto).statementId!;

    accounts = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accounts.find((a) => a.id === accB.id)?.currentBalanceCents).toBe(50000);

    // Pay statement in full -> status becomes 'paid'
    const payRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagar Elo',
        amountCents: 15000,
        occurredOn: '2026-12-22',
        financialAccountId: accA.id,
        statementId: stmtId,
      },
    });
    const payTxId = (payRes.json().transaction as TransactionDto).id;

    let stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    expect(stmts.find((s) => s.id === stmtId)?.status).toBe('paid');

    // Delete statement payment -> balance restored & statement no longer paid
    const delPay = await app.inject({
      method: 'DELETE',
      url: `/transactions/${payTxId}`,
      headers: alice.mutationHeaders,
    });
    expect(delPay.statusCode).toBe(204);

    accounts = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accounts.find((a) => a.id === accA.id)?.currentBalanceCents).toBe(50000);

    stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    expect(stmts.find((s) => s.id === stmtId)?.status).not.toBe('paid');
    expect(stmts.find((s) => s.id === stmtId)?.remainingBalanceCents).toBe(15000);

    await app.close();
  });

  it('requires explicit reassignment or uncategorize when deleting a Category in use and preserves 100% of transactions (CA-02)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const acc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Carteira', type: 'cash', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const cat1 = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Pets' },
      })
    ).json().category as CategoryDto;

    const cat2 = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Casa' },
      })
    ).json().category as CategoryDto;

    // Create 2 transactions using cat1
    for (const desc of ['Ração', 'Veterinário']) {
      const res = await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: desc,
          amountCents: 5000,
          occurredOn: '2026-05-10',
          financialAccountId: acc.id,
          categoryId: cat1.id,
        },
      });
      expect(res.statusCode).toBe(201);
    }

    // Category listing reports transactionCount = 2
    const catsList = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    expect(catsList.find((c) => c.id === cat1.id)?.transactionCount).toBe(2);

    // Renaming a category in use preserves real transactionCount in the response
    const renamedCat1 = await app.inject({
      method: 'PATCH',
      url: `/categories/${cat1.id}`,
      headers: alice.mutationHeaders,
      payload: { name: 'Animais' },
    });
    expect(renamedCat1.statusCode).toBe(200);
    expect((renamedCat1.json().category as CategoryDto).transactionCount).toBe(2);

    // Archiving a candidate category blocks using it as replacementCategoryId (400)
    const archivedCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Antiga' },
      })
    ).json().category as CategoryDto;
    await app.inject({
      method: 'POST',
      url: `/categories/${archivedCat.id}/archive`,
      headers: alice.mutationHeaders,
    });

    const delArchivedReplacement = await app.inject({
      method: 'DELETE',
      url: `/categories/${cat1.id}?replacementCategoryId=${archivedCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delArchivedReplacement.statusCode).toBe(400);

    // Deleting cat1 without choice fails with 409 Conflict
    const delWithoutChoice = await app.inject({
      method: 'DELETE',
      url: `/categories/${cat1.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delWithoutChoice.statusCode).toBe(409);
    expect(delWithoutChoice.json().transactionCount).toBe(2);

    // Reassigning cat1 -> cat2 succeeds and keeps both transactions under cat2
    const delReassign = await app.inject({
      method: 'DELETE',
      url: `/categories/${cat1.id}?replacementCategoryId=${cat2.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delReassign.statusCode).toBe(204);

    const afterReassign = (
      await app.inject({
        method: 'GET',
        url: `/transactions?categoryId=${cat2.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(afterReassign.transactions).toHaveLength(2);

    // Deleting cat2 with uncategorize=true sets categoryId = null and preserves both transactions
    const delUncat = await app.inject({
      method: 'DELETE',
      url: `/categories/${cat2.id}?uncategorize=true`,
      headers: alice.mutationHeaders,
    });
    expect(delUncat.statusCode).toBe(204);

    const uncatList = (
      await app.inject({
        method: 'GET',
        url: '/transactions?categoryId=uncategorized',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(uncatList.transactions).toHaveLength(2);
    expect(uncatList.transactions.every((t) => t.categoryId === null)).toBe(true);

    await app.close();
  });

  it('supports combined filters (period, type, account, card, statement, category, text) and pagination isolated per user', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const aliceAcc1 = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'NuConta', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceAcc2 = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Poupança', type: 'savings', initialBalanceCents: 0 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Inter', brand: 'mastercard', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const aliceCats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    const foodCat = aliceCats.find((c) => c.name === 'Alimentação')!;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    // Seed Bob transaction with matching description
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: bob.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Mercado Central 100%',
        amountCents: 9999,
        occurredOn: '2026-04-05',
        financialAccountId: bobAcc.id,
      },
    });

    // Seed Alice transactions
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Mercado Central 100%',
        amountCents: 12000,
        occurredOn: '2026-04-05',
        financialAccountId: aliceAcc1.id,
        categoryId: foodCat.id,
      },
    });

    const cardTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Mercado Express',
        amountCents: 7500,
        occurredOn: '2026-04-08',
        creditCardId: aliceCard.id,
        categoryId: foodCat.id,
      },
    });
    const cardStmtId = (cardTxRes.json().transaction as TransactionDto).statementId!;

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Aplicação poupança',
        amountCents: 30000,
        occurredOn: '2026-04-12',
        financialAccountId: aliceAcc1.id,
        destinationFinancialAccountId: aliceAcc2.id,
      },
    });

    // Combined filter: period + type + category + search with literal '%'
    const combined = (
      await app.inject({
        method: 'GET',
        url: `/transactions?startDate=2026-04-01&endDate=2026-04-10&type=expense&categoryId=${foodCat.id}&search=${encodeURIComponent('100%')}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(combined.transactions).toHaveLength(1);
    expect(combined.transactions[0]?.description).toBe('Mercado Central 100%');
    expect(combined.transactions[0]?.amountCents).toBe(12000);

    // Filter by destination financial account includes incoming transfer
    const destAccFilter = (
      await app.inject({
        method: 'GET',
        url: `/transactions?financialAccountId=${aliceAcc2.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(destAccFilter.transactions).toHaveLength(1);
    expect(destAccFilter.transactions[0]?.type).toBe('transfer');

    // Filter by creditCardId + statementId
    const cardFilter = (
      await app.inject({
        method: 'GET',
        url: `/transactions?creditCardId=${aliceCard.id}&statementId=${cardStmtId}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(cardFilter.transactions).toHaveLength(1);
    expect(cardFilter.transactions[0]?.description).toBe('Mercado Express');

    // Filter by categoryId=uncategorized excludes transfers and statement payments
    const uncatOnly = (
      await app.inject({
        method: 'GET',
        url: '/transactions?categoryId=uncategorized',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(uncatOnly.transactions).toHaveLength(0);

    // Pagination
    const page1 = (
      await app.inject({
        method: 'GET',
        url: '/transactions?page=1&pageSize=2',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(page1.transactions).toHaveLength(2);
    expect(page1.pagination.totalItems).toBe(3);
    expect(page1.pagination.totalPages).toBe(2);

    const page2 = (
      await app.inject({
        method: 'GET',
        url: '/transactions?page=2&pageSize=2',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(page2.transactions).toHaveLength(1);

    await app.close();
  });

  it('enforces CSRF, 404 isolation between users (SEC-02, SEC-03 Scenario 1) and PostgreSQL CHECK constraints', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    // Missing CSRF fails with 403
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: { cookie: alice.cookie },
      payload: {
        type: 'income',
        description: 'Sem CSRF',
        amountCents: 1000,
        occurredOn: '2026-04-01',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(noCsrf.statusCode).toBe(403);

    const aliceTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Dado Privado Alice',
        amountCents: 4500,
        occurredOn: '2026-04-02',
        financialAccountId: aliceAcc.id,
      },
    });
    const aliceTxId = (aliceTxRes.json().transaction as TransactionDto).id;

    // Scenario 1 (docs/SECURITY.md): Bob cannot GET, PATCH, or DELETE Alice's private transaction
    const bobGet = await app.inject({
      method: 'GET',
      url: `/transactions/${aliceTxId}`,
      headers: { cookie: bob.cookie },
    });
    expect(bobGet.statusCode).toBe(404);
    expect(bobGet.body).not.toContain('Dado Privado Alice');

    const bobPatch = await app.inject({
      method: 'PATCH',
      url: `/transactions/${aliceTxId}`,
      headers: bob.mutationHeaders,
      payload: { description: 'Tentativa IDOR' },
    });
    expect(bobPatch.statusCode).toBe(404);

    const bobDelete = await app.inject({
      method: 'DELETE',
      url: `/transactions/${aliceTxId}`,
      headers: bob.mutationHeaders,
    });
    expect(bobDelete.statusCode).toBe(404);

    // Bob cannot create transaction referencing Alice's financial account
    const bobCrossAccount = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: bob.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Transferência cross-tenant',
        amountCents: 1000,
        occurredOn: '2026-04-03',
        financialAccountId: bobAcc.id,
        destinationFinancialAccountId: aliceAcc.id,
      },
    });
    expect(bobCrossAccount.statusCode).toBe(404);

    await app.close();

    // Direct PostgreSQL Core CHECK constraint tests
    await expect(
      pool.query(
        `INSERT INTO transactions (owner_user_id, type, description, amount_cents, occurred_on, financial_account_id)
         VALUES ($1, 'income', 'Zero', 0, '2026-04-01', $2)`,
        [alice.user.id, aliceAcc.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO transactions (owner_user_id, type, description, amount_cents, occurred_on, financial_account_id, destination_financial_account_id)
         VALUES ($1, 'transfer', 'Mesma conta', 1000, '2026-04-01', $2, $2)`,
        [alice.user.id, aliceAcc.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO transactions (owner_user_id, type, description, amount_cents, occurred_on)
         VALUES ($1, 'income', 'Sem conta', 1000, '2026-04-01')`,
        [alice.user.id],
      ),
    ).rejects.toThrow();
  });

  it('handles PATCH edge cases: preserves statement on description edit after closingDay change, recalculates on occurredOn change, supports type/statementId switches', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const accA = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta A', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const accB = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta B', type: 'savings', initialBalanceCents: 10000 },
      })
    ).json().account as FinancialAccountDto;

    const card1 = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão 1', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const card2 = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão 2', brand: 'mastercard', closingDay: 15, dueDay: 25 },
      })
    ).json().creditCard as CreditCardDto;

    // Purchase on 2026-03-08 (<= closingDay 10) -> Statement 03/2026
    const expRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Compra original',
        amountCents: 12000,
        occurredOn: '2026-03-08',
        creditCardId: card1.id,
      },
    });
    expect(expRes.statusCode).toBe(201);
    const tx = expRes.json().transaction as TransactionDto;
    const originalStmtId = tx.statementId!;

    // Change card1 closingDay from 10 to 5, then edit ONLY description -> must NOT silently move statement
    await app.inject({
      method: 'PATCH',
      url: `/credit-cards/${card1.id}`,
      headers: alice.mutationHeaders,
      payload: { closingDay: 5 },
    });

    const renameOnly = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Compra corrigida' },
    });
    expect(renameOnly.statusCode).toBe(200);
    expect((renameOnly.json().transaction as TransactionDto).statementId).toBe(originalStmtId);

    // Now edit occurredOn to 2026-04-02 -> must recalculate and allocate to Statement 04/2026
    const moveDate = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { occurredOn: '2026-04-02' },
    });
    expect(moveDate.statusCode).toBe(200);
    const aprilStmtId = (moveDate.json().transaction as TransactionDto).statementId!;
    expect(aprilStmtId).not.toBe(originalStmtId);

    // Explicit PATCH of statementId on card expense moves it back to originalStmtId
    const explicitStmtMove = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { statementId: originalStmtId },
    });
    expect(explicitStmtMove.statusCode).toBe(200);
    expect((explicitStmtMove.json().transaction as TransactionDto).statementId).toBe(originalStmtId);

    // Switching card expense to account with { financialAccountId, statementId: null } works
    const cardToAcc = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { financialAccountId: accA.id, statementId: null },
    });
    expect(cardToAcc.statusCode).toBe(200);
    expect((cardToAcc.json().transaction as TransactionDto).financialAccountId).toBe(accA.id);
    expect((cardToAcc.json().transaction as TransactionDto).statementId).toBeNull();

    // Switching account expense to statement via { statementId } works
    const accToStmt = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { statementId: originalStmtId },
    });
    expect(accToStmt.statusCode).toBe(200);
    expect((accToStmt.json().transaction as TransactionDto).statementId).toBe(originalStmtId);
    expect((accToStmt.json().transaction as TransactionDto).financialAccountId).toBeNull();

    // POST expense with mismatched creditCardId and statementId fails with 400
    const card2Stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card2.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    const card2StmtId = card2Stmts[0]!.id;

    const mismatchedCardStmt = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Inconsistente',
        amountCents: 1000,
        occurredOn: '2026-04-01',
        creditCardId: card1.id,
        statementId: card2StmtId,
      },
    });
    expect(mismatchedCardStmt.statusCode).toBe(400);

    // PATCH changing type from expense -> transfer works and updates both balances
    const changeToTransfer = await app.inject({
      method: 'PATCH',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        financialAccountId: accA.id,
        destinationFinancialAccountId: accB.id,
      },
    });
    expect(changeToTransfer.statusCode).toBe(200);
    expect((changeToTransfer.json().transaction as TransactionDto).type).toBe('transfer');

    // Statement payment PATCH switching statementId to another card's statement succeeds
    const payRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagamento',
        amountCents: 5000,
        occurredOn: '2026-04-10',
        financialAccountId: accA.id,
        statementId: originalStmtId,
      },
    });
    const payId = (payRes.json().transaction as TransactionDto).id;

    const switchPayStmt = await app.inject({
      method: 'PATCH',
      url: `/transactions/${payId}`,
      headers: alice.mutationHeaders,
      payload: { statementId: card2StmtId },
    });
    expect(switchPayStmt.statusCode).toBe(200);
    expect((switchPayStmt.json().transaction as TransactionDto).statementId).toBe(card2StmtId);
    expect((switchPayStmt.json().transaction as TransactionDto).creditCardId).toBe(card2.id);

    await app.close();
  });

  it('redacts transaction descriptions, amounts, search queries, and cookies from logs (SEC-09)', async () => {
    const logChunks: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logChunks.push(chunk.toString());
        callback();
      },
    });

    const app = await buildApp({ pool, logLevel: 'info', logStream, allowedOrigin: ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const acc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Privada', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const secretDescription = 'ConsultaMedicaSigilosaXYZ987';
    const secretAmount = 765432;

    const createRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: secretDescription,
        amountCents: secretAmount,
        occurredOn: '2026-04-10',
        financialAccountId: acc.id,
      },
    });
    expect(createRes.statusCode).toBe(201);

    const searchTerm = 'SigilosaXYZ987';
    const searchRes = await app.inject({
      method: 'GET',
      url: `/transactions?search=${encodeURIComponent(searchTerm)}`,
      headers: { cookie: alice.cookie },
    });
    expect(searchRes.statusCode).toBe(200);

    // Explicitly log an object carrying transaction fields to confirm Pino redaction paths
    app.log.info(
      { description: secretDescription, amountCents: secretAmount, payload: { description: secretDescription, amountCents: secretAmount } },
      'Transaction redaction check',
    );

    const combinedLogs = logChunks.join('\n');
    expect(combinedLogs).not.toContain(secretDescription);
    expect(combinedLogs).not.toContain(String(secretAmount));
    expect(combinedLogs).not.toContain(searchTerm);
    expect(combinedLogs).not.toContain(alice.cookie);
    expect(combinedLogs).toContain('[REDACTED]');

    await app.close();
  });
});
