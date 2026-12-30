import {
  DEFAULT_CATEGORY_NAMES,
  type CategoryDto,
  type CreditCardDto,
  type ExpenseAdjustmentDto,
  type FinancialAccountDto,
  type InstallmentPurchaseDetailResponse,
  type StatementDto,
  type TransactionDto,
  type TransactionListResponse,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import type { DomainEventBus } from '../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../shared/infrastructure/database/databaseTokens.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';
import {
  EXPENSE_ADJUSTMENT_RECORDED_EVENT,
  type ExpenseAdjustmentRecordedEvent,
} from '../expense-adjustments/index.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ?? 'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Financial Core Modules — Accounts, Cards, Statements, Categories, Transactions, Installments & Adjustments Integration', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE expense_adjustments, audit, transactions, installment_purchases, statements, cards, accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('seeds private default categories via UserRegisteredEvent, enforces /accounts CRUD & strict 404 isolation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const catsRes = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: alice.cookie },
    });
    expect(catsRes.statusCode).toBe(200);
    const aliceCats = catsRes.json().categories as CategoryDto[];
    expect(aliceCats).toHaveLength(DEFAULT_CATEGORY_NAMES.length);

    const dupCat = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: alice.mutationHeaders,
      payload: { name: aliceCats[0]!.name.toUpperCase() },
    });
    expect(dupCat.statusCode).toBe(409);
    expect(dupCat.json().code).toBe('CATEGORY_NAME_CONFLICT');

    const accRes = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: alice.mutationHeaders,
      payload: {
        name: 'Conta Corrente',
        type: 'checking',
        bankCode: 'itau',
        initialBalanceCents: 100000,
      },
    });
    expect(accRes.statusCode).toBe(201);
    const aliceAcc = accRes.json().account as FinancialAccountDto;
    expect(aliceAcc.currentBalanceCents).toBe(100000);

    const bobPatchAliceAcc = await app.inject({
      method: 'PATCH',
      url: `/accounts/${aliceAcc.id}`,
      headers: bob.mutationHeaders,
      payload: { name: 'Hacked' },
    });
    expect(bobPatchAliceAcc.statusCode).toBe(404);

    const archived = await app.inject({
      method: 'POST',
      url: `/accounts/${aliceAcc.id}/archive`,
      headers: alice.mutationHeaders,
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().account.archivedAt).toBeTruthy();

    const unarchived = await app.inject({
      method: 'POST',
      url: `/accounts/${aliceAcc.id}/unarchive`,
      headers: alice.mutationHeaders,
    });
    expect(unarchived.statusCode).toBe(200);
    expect(unarchived.json().account.archivedAt).toBeNull();

    await app.close();
  });

  it('reconciles account balances, transfers, /cards statements, category safe-delete, and filters across independent DDD modules', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const acc1 = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta 1', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const acc2 = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Poupança', type: 'savings', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Itaú Platinum', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const customCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Viagens' },
      })
    ).json().category as CategoryDto;

    const fallbackCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Lazer Extra' },
      })
    ).json().category as CategoryDto;

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'income',
        description: 'Salário',
        amountCents: 50000,
        occurredOn: '2026-06-05',
        financialAccountId: acc1.id,
        categoryId: customCat.id,
      },
    });

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'Reserva',
        amountCents: 20000,
        occurredOn: '2026-06-06',
        financialAccountId: acc1.id,
        destinationFinancialAccountId: acc2.id,
      },
    });

    const cardExpense = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Hotel',
          amountCents: 30000,
          occurredOn: '2026-06-08',
          creditCardId: card.id,
          categoryId: customCat.id,
        },
      })
    ).json().transaction as TransactionDto;
    expect(cardExpense.statementId).toBeTruthy();

    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'statement_payment',
        description: 'Pagamento fatura',
        amountCents: 30000,
        occurredOn: '2026-06-18',
        financialAccountId: acc1.id,
        statementId: cardExpense.statementId,
      },
    });

    const accountsRes = (
      await app.inject({
        method: 'GET',
        url: '/accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accountsRes.find((a) => a.id === acc1.id)?.currentBalanceCents).toBe(100000);
    expect(accountsRes.find((a) => a.id === acc2.id)?.currentBalanceCents).toBe(70000);

    const stmtsRes = (
      await app.inject({
        method: 'GET',
        url: `/cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    const juneStmt = stmtsRes.find((s) => s.id === cardExpense.statementId)!;
    expect(juneStmt.totalExpensesCents).toBe(30000);
    expect(juneStmt.paidAmountCents).toBe(30000);
    expect(juneStmt.remainingBalanceCents).toBe(0);
    expect(juneStmt.status).toBe('paid');

    const listRes = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(listRes.summary.totalIncomeCents).toBe(50000);
    expect(listRes.summary.totalExpenseCents).toBe(30000);
    expect(listRes.summary.totalTransfersCents).toBe(20000);
    expect(listRes.summary.totalStatementPaymentsCents).toBe(30000);

    const delInUse = await app.inject({
      method: 'DELETE',
      url: `/categories/${customCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delInUse.statusCode).toBe(409);
    expect(delInUse.json().code).toBe('CATEGORY_IN_USE');
    expect(delInUse.json().details).toEqual({ transactionCount: 2 });

    const invalidUuidRes = await app.inject({
      method: 'GET',
      url: '/transactions/not-a-valid-uuid',
      headers: { cookie: alice.cookie },
    });
    expect(invalidUuidRes.statusCode).toBe(400);
    expect(invalidUuidRes.json().code).toBe('INVALID_UUID');
    expect(invalidUuidRes.json().requestId).toBeTruthy();

    const delReassigned = await app.inject({
      method: 'DELETE',
      url: `/categories/${customCat.id}?replacementCategoryId=${fallbackCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delReassigned.statusCode).toBe(204);

    const txAfterReassign = (
      await app.inject({
        method: 'GET',
        url: `/transactions/${cardExpense.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as TransactionDto;
    expect(txAfterReassign.categoryId).toBe(fallbackCat.id);

    await app.close();
  });

  it('handles Installment Purchases and Expense Adjustments with event emission and ordered account deletion cleanup', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const eventBus = app.get<DomainEventBus>(DOMAIN_EVENT_BUS);
    const recordedAdjustments: ExpenseAdjustmentRecordedEvent[] = [];
    eventBus.subscribe<ExpenseAdjustmentRecordedEvent>(EXPENSE_ADJUSTMENT_RECORDED_EVENT, async (event) => {
      recordedAdjustments.push(event);
    });

    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const acc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão', brand: 'mastercard', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const instRes = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: 'Fone Bluetooth',
        totalAmountCents: 10000,
        totalInstallments: 3,
        purchaseDate: '2026-06-05',
        creditCardId: card.id,
      },
    });
    expect(instRes.statusCode).toBe(201);
    const detail = instRes.json() as InstallmentPurchaseDetailResponse;
    expect(detail.installments.map((i) => i.amountCents)).toEqual([3334, 3333, 3333]);

    const delSingle = await app.inject({
      method: 'DELETE',
      url: `/transactions/${detail.installments[0]!.transactionId}`,
      headers: alice.mutationHeaders,
    });
    expect(delSingle.statusCode).toBe(400);

    const delPurchase = await app.inject({
      method: 'DELETE',
      url: `/installment-purchases/${detail.installmentPurchase.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delPurchase.statusCode).toBe(204);

    const cardTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Consulta Médica',
          amountCents: 20000,
          occurredOn: '2026-06-05',
          creditCardId: card.id,
        },
      })
    ).json().transaction as TransactionDto;

    const refundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${cardTx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno parcial clínica',
        amountCents: 8000,
        occurredOn: '2026-06-06',
      },
    });
    expect(refundRes.statusCode).toBe(201);
    expect((refundRes.json().adjustment as ExpenseAdjustmentDto).statementId).toBe(cardTx.statementId);

    const reimbRes = await app.inject({
      method: 'POST',
      url: `/transactions/${cardTx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'reimbursement',
        description: 'Reembolso plano de saúde',
        amountCents: 5000,
        occurredOn: '2026-06-07',
        financialAccountId: acc.id,
      },
    });
    expect(reimbRes.statusCode).toBe(201);
    expect(recordedAdjustments).toHaveLength(2);

    const stmts = (
      await app.inject({
        method: 'GET',
        url: `/cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    const stmt = stmts.find((s) => s.id === cardTx.statementId)!;
    expect(stmt.totalExpensesCents).toBe(20000);
    expect(stmt.refundCreditsCents).toBe(8000);
    expect(stmt.remainingBalanceCents).toBe(12000);

    const accounts = (
      await app.inject({
        method: 'GET',
        url: '/accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accounts[0]!.currentBalanceCents).toBe(105000);

    const txDetail = (
      await app.inject({
        method: 'GET',
        url: `/transactions/${cardTx.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as TransactionDto;
    expect(txDetail.refundedAmountCents).toBe(8000);
    expect(txDetail.reimbursedAmountCents).toBe(5000);
    expect(txDetail.netAmountCents).toBe(7000);

    const delAccountRes = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: alice.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(delAccountRes.statusCode).toBe(204);

    const [txCount, accCount, catCount] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM transactions WHERE owner_user_id = $1', [alice.user.id]),
      pool.query('SELECT COUNT(*) FROM accounts WHERE owner_user_id = $1', [alice.user.id]),
      pool.query('SELECT COUNT(*) FROM categories WHERE owner_user_id = $1', [alice.user.id]),
    ]);
    expect(Number(txCount.rows[0].count)).toBe(0);
    expect(Number(accCount.rows[0].count)).toBe(0);
    expect(Number(catCount.rows[0].count)).toBe(0);

    await app.close();
  });

  it('prevents duplicate financial creations via Idempotency-Key across transactions, installments, and adjustments (including concurrent retries)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Idem', 'alice-idem@example.com');
    const bob = await registerTestUser(app, 'Bob Idem', 'bob-idem@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', bankCode: 'itau', initialBalanceCents: 200000 },
      })
    ).json().account as FinancialAccountDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', bankCode: 'itau', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Itaucard', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    // 1. Malformed Idempotency-Key -> 400 INVALID_IDEMPOTENCY_KEY
    const badKeyRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: { ...alice.mutationHeaders, 'idempotency-key': 'bad key' },
      payload: {
        type: 'expense',
        description: 'Teste invalido',
        amountCents: 1000,
        occurredOn: '2026-06-10',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(badKeyRes.statusCode).toBe(400);
    expect(badKeyRes.json().code).toBe('INVALID_IDEMPOTENCY_KEY');

    // 2. Concurrent double-click on POST /transactions with same Idempotency-Key creates exactly 1 row
    const txPayload = {
      type: 'expense',
      description: 'Supermercado Duplo Clique',
      amountCents: 15000,
      occurredOn: '2026-06-10',
      financialAccountId: aliceAcc.id,
    };
    const [txRes1, txRes2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/transactions',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-tx-0001' },
        payload: txPayload,
      }),
      app.inject({
        method: 'POST',
        url: '/transactions',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-tx-0001' },
        payload: txPayload,
      }),
    ]);
    expect(txRes1.statusCode).toBe(201);
    expect(txRes2.statusCode).toBe(201);
    const createdTx1 = txRes1.json().transaction as TransactionDto;
    const createdTx2 = txRes2.json().transaction as TransactionDto;
    expect(createdTx2.id).toBe(createdTx1.id);

    const aliceTxList = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(aliceTxList.transactions).toHaveLength(1);

    // 3. Reusing the same Idempotency-Key with a different payload -> 409 IDEMPOTENCY_KEY_CONFLICT
    const conflictTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-tx-0001' },
      payload: { ...txPayload, amountCents: 99999 },
    });
    expect(conflictTxRes.statusCode).toBe(409);
    expect(conflictTxRes.json().code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // 4. Same Idempotency-Key used by another user is completely isolated
    const bobTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: { ...bob.mutationHeaders, 'idempotency-key': 'idem-tx-0001' },
      payload: {
        type: 'expense',
        description: 'Compra Bob',
        amountCents: 5000,
        occurredOn: '2026-06-10',
        financialAccountId: bobAcc.id,
      },
    });
    expect(bobTxRes.statusCode).toBe(201);
    expect((bobTxRes.json().transaction as TransactionDto).id).not.toBe(createdTx1.id);

    // 5. POST /installment-purchases replay returns same purchase & does not duplicate installments
    const instPayload = {
      description: 'Monitor 4K',
      totalAmountCents: 120000,
      totalInstallments: 3,
      purchaseDate: '2026-06-05',
      creditCardId: aliceCard.id,
    };
    const [instRes1, instRes2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/installment-purchases',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-inst-0001' },
        payload: instPayload,
      }),
      app.inject({
        method: 'POST',
        url: '/installment-purchases',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-inst-0001' },
        payload: instPayload,
      }),
    ]);
    expect(instRes1.statusCode).toBe(201);
    expect(instRes2.statusCode).toBe(201);
    const inst1 = instRes1.json() as InstallmentPurchaseDetailResponse;
    const inst2 = instRes2.json() as InstallmentPurchaseDetailResponse;
    expect(inst2.installmentPurchase.id).toBe(inst1.installmentPurchase.id);
    expect(inst2.installments).toHaveLength(3);

    const instCount = await pool.query('SELECT COUNT(*) FROM installment_purchases WHERE owner_user_id = $1', [
      alice.user.id,
    ]);
    expect(Number(instCount.rows[0].count)).toBe(1);

    // 6. POST /transactions/:id/adjustments replay returns same adjustment & does not duplicate
    const adjPayload = {
      kind: 'refund',
      description: 'Estorno parcial',
      amountCents: 3000,
      occurredOn: '2026-06-11',
      financialAccountId: aliceAcc.id,
    };
    const adjRes1 = await app.inject({
      method: 'POST',
      url: `/transactions/${createdTx1.id}/adjustments`,
      headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-adj-0001' },
      payload: adjPayload,
    });
    const adjRes2 = await app.inject({
      method: 'POST',
      url: `/transactions/${createdTx1.id}/adjustments`,
      headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-adj-0001' },
      payload: adjPayload,
    });
    expect(adjRes1.statusCode).toBe(201);
    expect(adjRes2.statusCode).toBe(201);
    const adj1 = adjRes1.json().adjustment as ExpenseAdjustmentDto;
    const adj2 = adjRes2.json().adjustment as ExpenseAdjustmentDto;
    expect(adj2.id).toBe(adj1.id);

    const adjListRes = await app.inject({
      method: 'GET',
      url: `/transactions/${createdTx1.id}/adjustments`,
      headers: { cookie: alice.cookie },
    });
    expect(adjListRes.json().adjustments).toHaveLength(1);

    await app.close();
  });

  it('detects concurrent edits on PATCH /transactions/:id via optimistic version locking', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Version', 'alice-ver@example.com');

    const acc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const created = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Mercado v1',
          amountCents: 5000,
          occurredOn: '2026-06-10',
          financialAccountId: acc.id,
        },
      })
    ).json().transaction as TransactionDto & { version?: number };

    expect(created.version).toBe(1);

    const updatedRes = await app.inject({
      method: 'PATCH',
      url: `/transactions/${created.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Mercado v2', expectedVersion: 1 },
    });
    expect(updatedRes.statusCode).toBe(200);
    const updated = updatedRes.json().transaction as TransactionDto & { version?: number };
    expect(updated.version).toBe(2);
    expect(updated.description).toBe('Mercado v2');

    // Stale expectedVersion (e.g. second browser tab) -> 409 VERSION_CONFLICT without overwriting
    const staleRes = await app.inject({
      method: 'PATCH',
      url: `/transactions/${created.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Sobrescrita Silenciosa', expectedVersion: 1 },
    });
    expect(staleRes.statusCode).toBe(409);
    expect(staleRes.json().code).toBe('VERSION_CONFLICT');
    expect(staleRes.json().details).toEqual({ expectedVersion: 1, currentVersion: 2 });

    const reloaded = (
      await app.inject({
        method: 'GET',
        url: `/transactions/${created.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as TransactionDto & { version?: number };
    expect(reloaded.description).toBe('Mercado v2');
    expect(reloaded.version).toBe(2);

    // Omitting expectedVersion remains supported (optional) and still increments version
    const optionalRes = await app.inject({
      method: 'PATCH',
      url: `/transactions/${created.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Mercado v3' },
    });
    expect(optionalRes.statusCode).toBe(200);
    expect((optionalRes.json().transaction as TransactionDto & { version?: number }).version).toBe(3);

    await app.close();
  });

  it('persists non-BRL currency accounts, propagates currency to transactions, rejects cross-currency transfers, and enforces MAX_MONEY_CENTS (#20)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice MultiCurrency', 'alice-multi@example.com');

    const brlAccountRes = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: alice.mutationHeaders,
      payload: { name: 'Conta BRL', type: 'checking', initialBalanceCents: 100000, currencyCode: 'BRL' },
    });
    expect(brlAccountRes.statusCode).toBe(201);
    const brlAccount = brlAccountRes.json().account as FinancialAccountDto;
    expect(brlAccount.currencyCode).toBe('BRL');

    const usdAccountRes = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: alice.mutationHeaders,
      payload: { name: 'Wise USD', type: 'digital_wallet', initialBalanceCents: 50000, currencyCode: 'USD' },
    });
    expect(usdAccountRes.statusCode).toBe(201);
    const usdAccount = usdAccountRes.json().account as FinancialAccountDto;
    expect(usdAccount.currencyCode).toBe('USD');

    // Transaction inherits USD from its FinancialAccount
    const usdTxRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Cloud Hosting',
        amountCents: 4999,
        occurredOn: '2026-06-15',
        financialAccountId: usdAccount.id,
      },
    });
    expect(usdTxRes.statusCode).toBe(201);
    expect((usdTxRes.json().transaction as TransactionDto).currencyCode).toBe('USD');

    // Cross-currency transfer (BRL -> USD) is strictly rejected with CURRENCY_MISMATCH
    const mismatchTransfer = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'transfer',
        description: 'BRL to USD',
        amountCents: 10000,
        occurredOn: '2026-06-15',
        financialAccountId: brlAccount.id,
        destinationFinancialAccountId: usdAccount.id,
      },
    });
    expect(mismatchTransfer.statusCode).toBe(400);
    expect(mismatchTransfer.json().code).toBe('CURRENCY_MISMATCH');

    // Amounts beyond MAX_MONEY_CENTS are rejected at boundary
    const overflowTx = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'income',
        description: 'Too Large',
        amountCents: 1_000_000_000_000,
        occurredOn: '2026-06-15',
        financialAccountId: brlAccount.id,
      },
    });
    expect(overflowTx.statusCode).toBe(400);

    await app.close();
  });
});
