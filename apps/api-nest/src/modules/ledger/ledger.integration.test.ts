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
} from './index.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Ledger Module — NestJS + PostgreSQL Integration (Accounts, Cards, Categories, Transactions, Installments, Adjustments)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE expense_adjustments, audit_entries, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('seeds private default categories via UserRegisteredEvent, enforces CRUD & strict 404 isolation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    // Default categories seeded via DomainEventBus
    const catsRes = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: alice.cookie },
    });
    expect(catsRes.statusCode).toBe(200);
    const aliceCats = catsRes.json().categories as CategoryDto[];
    expect(aliceCats).toHaveLength(DEFAULT_CATEGORY_NAMES.length);

    // Duplicate active category name returns 409
    const dupCat = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: alice.mutationHeaders,
      payload: { name: aliceCats[0]!.name.toUpperCase() },
    });
    expect(dupCat.statusCode).toBe(409);
    expect(dupCat.json().code).toBe('CATEGORY_NAME_CONFLICT');

    // Create account + verify strict 404 cross-user isolation
    const accRes = await app.inject({
      method: 'POST',
      url: '/financial-accounts',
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
      url: `/financial-accounts/${aliceAcc.id}`,
      headers: bob.mutationHeaders,
      payload: { name: 'Hacked' },
    });
    expect(bobPatchAliceAcc.statusCode).toBe(404);

    // Archive and unarchive account
    const archived = await app.inject({
      method: 'POST',
      url: `/financial-accounts/${aliceAcc.id}/archive`,
      headers: alice.mutationHeaders,
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().account.archivedAt).toBeTruthy();

    const unarchived = await app.inject({
      method: 'POST',
      url: `/financial-accounts/${aliceAcc.id}/unarchive`,
      headers: alice.mutationHeaders,
    });
    expect(unarchived.statusCode).toBe(200);
    expect(unarchived.json().account.archivedAt).toBeNull();

    await app.close();
  });

  it('reconciles account balances, transfers, credit card statements, category safe-delete, and filters without SQL views', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const acc1 = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta 1', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const acc2 = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Poupança', type: 'savings', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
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

    // Income +500,00 -> acc1 = 1500,00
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

    // Transfer 200,00 from acc1 to acc2 -> acc1 = 1300,00, acc2 = 700,00 (ZERO income/expense impact)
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

    // Credit card expense 300,00 -> allocated to June 2026 statement; bank balances unchanged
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

    // Pay statement fully from acc1 -> acc1 = 1000,00, statement status = paid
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
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accountsRes.find((a) => a.id === acc1.id)?.currentBalanceCents).toBe(100000);
    expect(accountsRes.find((a) => a.id === acc2.id)?.currentBalanceCents).toBe(70000);

    const stmtsRes = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    const juneStmt = stmtsRes.find((s) => s.id === cardExpense.statementId)!;
    expect(juneStmt.totalExpensesCents).toBe(30000);
    expect(juneStmt.paidAmountCents).toBe(30000);
    expect(juneStmt.remainingBalanceCents).toBe(0);
    expect(juneStmt.status).toBe('paid');

    // Summary excludes transfer and statement_payment from income/expense totals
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

    // Safe category delete requires reassignment or uncategorize (returns 409 + transactionCount = 2)
    const delInUse = await app.inject({
      method: 'DELETE',
      url: `/categories/${customCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delInUse.statusCode).toBe(409);
    expect(delInUse.json().transactionCount).toBe(2);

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

  it('handles Installment Purchases and Expense Adjustments (Refund + Reimbursement) with event emission and account cleanup', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const eventBus = app.get<DomainEventBus>(DOMAIN_EVENT_BUS);
    const recordedAdjustments: ExpenseAdjustmentRecordedEvent[] = [];
    eventBus.subscribe<ExpenseAdjustmentRecordedEvent>(
      EXPENSE_ADJUSTMENT_RECORDED_EVENT,
      async (event) => {
        recordedAdjustments.push(event);
      },
    );

    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const acc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão', brand: 'mastercard', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    // 3x Installment Purchase of R$ 100,00 -> 3334 + 3333 + 3333 = 10000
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

    // Cannot delete single installment directly
    const delSingle = await app.inject({
      method: 'DELETE',
      url: `/transactions/${detail.installments[0]!.transactionId}`,
      headers: alice.mutationHeaders,
    });
    expect(delSingle.statusCode).toBe(400);

    // Delete full installment purchase atomically
    const delPurchase = await app.inject({
      method: 'DELETE',
      url: `/installment-purchases/${detail.installmentPurchase.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delPurchase.statusCode).toBe(204);

    // Create card expense R$ 200,00, then apply partial Refund R$ 80,00 + Reimbursement R$ 50,00 to bank account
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

    // Verify statement credit reduced remaining balance to 12000 and bank balance increased to 105000
    const stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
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
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(accounts[0]!.currentBalanceCents).toBe(105000);

    // Verify netAmountCents on transaction = 20000 - 8000 - 5000 = 7000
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

    // Account deletion cleans up ALL Ledger records via AccountDeletionRequestedEvent!
    const delAccountRes = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: alice.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(delAccountRes.statusCode).toBe(204);

    const [txCount, accCount, catCount] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM transactions WHERE owner_user_id = $1', [alice.user.id]),
      pool.query('SELECT COUNT(*) FROM financial_accounts WHERE owner_user_id = $1', [alice.user.id]),
      pool.query('SELECT COUNT(*) FROM categories WHERE owner_user_id = $1', [alice.user.id]),
    ]);
    expect(Number(txCount.rows[0].count)).toBe(0);
    expect(Number(accCount.rows[0].count)).toBe(0);
    expect(Number(catCount.rows[0].count)).toBe(0);

    await app.close();
  });
});
