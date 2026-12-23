import { Writable } from 'node:stream';
import type {
  CategoryDto,
  CreditCardDto,
  InstallmentPurchaseDetailResponse,
  StatementDto,
  TransactionListResponse,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Installment Purchases & Installments (TASK-005)', () => {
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

  it('creates N installments across N consecutive statements with exact cent sum and no duplication in purchase month (CA-02)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Nubank', brand: 'mastercard', closingDay: 25, dueDay: 5 },
      })
    ).json().creditCard as CreditCardDto;

    const cats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    const eduCat = cats.find((c) => c.name === 'Educação')!;

    // R$ 100,00 in 3x on 2026-11-26 (after closing day 25) -> statements 01/2027, 02/2027, 03/2027
    const createRes = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: 'Curso TypeScript',
        totalAmountCents: 10000,
        totalInstallments: 3,
        purchaseDate: '2026-11-26',
        creditCardId: card.id,
        categoryId: eduCat.id,
      },
    });
    expect(createRes.statusCode).toBe(201);

    const created = createRes.json() as InstallmentPurchaseDetailResponse;
    expect(created.installmentPurchase.totalAmountCents).toBe(10000);
    expect(created.installmentPurchase.totalInstallments).toBe(3);
    expect(created.installments).toHaveLength(3);
    expect(created.installments.map((i) => i.amountCents)).toEqual([3334, 3333, 3333]);
    expect(created.installments.reduce((sum, i) => sum + i.amountCents, 0)).toBe(10000);
    expect(
      created.installments.map((i) => `${i.referenceYear}-${String(i.referenceMonth).padStart(2, '0')}`),
    ).toEqual(['2027-01', '2027-02', '2027-03']);

    // Statements each contain ONLY their respective installment amount
    const stmts = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];

    const jan2027 = stmts.find((s) => s.referenceYear === 2027 && s.referenceMonth === 1);
    const feb2027 = stmts.find((s) => s.referenceYear === 2027 && s.referenceMonth === 2);
    const mar2027 = stmts.find((s) => s.referenceYear === 2027 && s.referenceMonth === 3);
    expect(jan2027?.totalExpensesCents).toBe(3334);
    expect(feb2027?.totalExpensesCents).toBe(3333);
    expect(mar2027?.totalExpensesCents).toBe(3333);

    // Querying November 2026 returns ONLY installment 1/3 (never the full R$ 100,00)
    const novList = (
      await app.inject({
        method: 'GET',
        url: '/transactions?startDate=2026-11-01&endDate=2026-11-30',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;

    expect(novList.transactions).toHaveLength(1);
    expect(novList.transactions[0]?.installmentNumber).toBe(1);
    expect(novList.transactions[0]?.totalInstallments).toBe(3);
    expect(novList.transactions[0]?.installmentPurchaseId).toBe(created.installmentPurchase.id);
    expect(novList.summary.totalExpenseCents).toBe(3334);

    await app.close();
  });

  it('allows inspecting original purchase from any installment, guards installment integrity, reassigns category, and deletes atomically', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const customCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Eletrônicos' },
      })
    ).json().category as CategoryDto;

    const cats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];
    const lazerCat = cats.find((c) => c.name === 'Lazer')!;

    // R$ 1.000,00 in 7x -> [14290, 14285, ...]
    const createRes = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: 'Monitor 4K',
        totalAmountCents: 100000,
        totalInstallments: 7,
        purchaseDate: '2026-04-05',
        creditCardId: card.id,
        categoryId: customCat.id,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as InstallmentPurchaseDetailResponse;
    const secondInstallment = created.installments[1]!;

    // Query original purchase from the transaction list's installmentPurchaseId
    const txRes = await app.inject({
      method: 'GET',
      url: `/transactions/${secondInstallment.transactionId}`,
      headers: { cookie: alice.cookie },
    });
    const purchaseId = txRes.json().transaction.installmentPurchaseId as string;

    const detailRes = await app.inject({
      method: 'GET',
      url: `/installment-purchases/${purchaseId}`,
      headers: { cookie: alice.cookie },
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = detailRes.json() as InstallmentPurchaseDetailResponse;
    expect(detail.installmentPurchase.totalAmountCents).toBe(100000);
    expect(detail.installments).toHaveLength(7);
    expect(detail.installments.reduce((acc, i) => acc + i.amountCents, 0)).toBe(100000);

    // Structural PATCH (changing amountCents) or isolated DELETE of one installment is rejected with 400
    const badPatch = await app.inject({
      method: 'PATCH',
      url: `/transactions/${secondInstallment.transactionId}`,
      headers: alice.mutationHeaders,
      payload: { amountCents: 99999 },
    });
    expect(badPatch.statusCode).toBe(400);

    const badDelete = await app.inject({
      method: 'DELETE',
      url: `/transactions/${secondInstallment.transactionId}`,
      headers: alice.mutationHeaders,
    });
    expect(badDelete.statusCode).toBe(400);

    // Editing only description on one installment works
    const okPatch = await app.inject({
      method: 'PATCH',
      url: `/transactions/${secondInstallment.transactionId}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Monitor 4K (parcela 2)' },
    });
    expect(okPatch.statusCode).toBe(200);

    // Deleting category in use with replacement updates both transactions AND installment_purchase
    const delCat = await app.inject({
      method: 'DELETE',
      url: `/categories/${customCat.id}?replacementCategoryId=${lazerCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delCat.statusCode).toBe(204);

    const detailAfterCatDelete = (
      await app.inject({
        method: 'GET',
        url: `/installment-purchases/${purchaseId}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as InstallmentPurchaseDetailResponse;
    expect(detailAfterCatDelete.installmentPurchase.categoryId).toBe(lazerCat.id);

    // Even if all individual installments were recategorized away from lazerCat, deleting lazerCat with replacement updates installment_purchases
    const backupCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: alice.mutationHeaders,
        payload: { name: 'Tecnologia' },
      })
    ).json().category as CategoryDto;

    for (const inst of detail.installments) {
      await app.inject({
        method: 'PATCH',
        url: `/transactions/${inst.transactionId}`,
        headers: alice.mutationHeaders,
        payload: { categoryId: backupCat.id },
      });
    }

    const delLazer = await app.inject({
      method: 'DELETE',
      url: `/categories/${lazerCat.id}?replacementCategoryId=${backupCat.id}`,
      headers: alice.mutationHeaders,
    });
    expect(delLazer.statusCode).toBe(204);

    const detailAfterLazerDelete = (
      await app.inject({
        method: 'GET',
        url: `/installment-purchases/${purchaseId}`,
        headers: { cookie: alice.cookie },
      })
    ).json() as InstallmentPurchaseDetailResponse;
    expect(detailAfterLazerDelete.installmentPurchase.categoryId).toBe(backupCat.id);

    // Deleting the entire installment purchase removes all 7 installments and zeroes statement totals
    const delPurchase = await app.inject({
      method: 'DELETE',
      url: `/installment-purchases/${purchaseId}`,
      headers: alice.mutationHeaders,
    });
    expect(delPurchase.statusCode).toBe(204);

    const listAfterDel = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(listAfterDel.transactions).toHaveLength(0);

    const stmtsAfterDel = (
      await app.inject({
        method: 'GET',
        url: `/credit-cards/${card.id}/statements`,
        headers: { cookie: alice.cookie },
      })
    ).json().statements as StatementDto[];
    expect(stmtsAfterDel.every((s) => s.totalExpensesCents === 0)).toBe(true);

    await app.close();
  });

  it('enforces CSRF, 404 isolation between users (SEC-02, SEC-03), log redaction (SEC-09), and PostgreSQL core constraints', async () => {
    const logChunks: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logChunks.push(chunk.toString());
        callback();
      },
    });

    const app = await buildApp({ pool, logLevel: 'info', logStream, allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão Alice', brand: 'elo', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    // Missing CSRF fails with 403
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: { cookie: alice.cookie },
      payload: {
        description: 'Sem CSRF',
        totalAmountCents: 20000,
        totalInstallments: 2,
        purchaseDate: '2026-04-05',
        creditCardId: aliceCard.id,
      },
    });
    expect(noCsrf.statusCode).toBe(403);

    const secretDesc = 'NotebookPrivadoParceladoZZZ';
    const secretTotal = 543210;

    const createRes = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: secretDesc,
        totalAmountCents: secretTotal,
        totalInstallments: 3,
        purchaseDate: '2026-04-05',
        creditCardId: aliceCard.id,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as InstallmentPurchaseDetailResponse;
    const purchaseId = created.installmentPurchase.id;

    // Reject installment purchase whose last statement exceeds year 2100 with 400 (not 500)
    const beyond2100 = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: alice.mutationHeaders,
      payload: {
        description: 'Futuro distante',
        totalAmountCents: 24000,
        totalInstallments: 24,
        purchaseDate: '2099-06-15',
        creditCardId: aliceCard.id,
      },
    });
    expect(beyond2100.statusCode).toBe(400);

    // Bob cannot view or delete Alice's installment purchase (404 Not Found)
    const bobGet = await app.inject({
      method: 'GET',
      url: `/installment-purchases/${purchaseId}`,
      headers: { cookie: bob.cookie },
    });
    expect(bobGet.statusCode).toBe(404);
    expect(bobGet.body).not.toContain(secretDesc);

    const bobDelete = await app.inject({
      method: 'DELETE',
      url: `/installment-purchases/${purchaseId}`,
      headers: bob.mutationHeaders,
    });
    expect(bobDelete.statusCode).toBe(404);

    // Bob cannot create installment purchase on Alice's credit card
    const bobCrossCard = await app.inject({
      method: 'POST',
      url: '/installment-purchases',
      headers: bob.mutationHeaders,
      payload: {
        description: 'Cross tenant',
        totalAmountCents: 10000,
        totalInstallments: 2,
        purchaseDate: '2026-04-05',
        creditCardId: aliceCard.id,
      },
    });
    expect(bobCrossCard.statusCode).toBe(404);

    // SEC-09 log redaction check
    app.log.info(
      { description: secretDesc, totalAmountCents: secretTotal },
      'Installment redaction check',
    );
    const combinedLogs = logChunks.join('\n');
    expect(combinedLogs).not.toContain(secretDesc);
    expect(combinedLogs).not.toContain(String(secretTotal));
    expect(combinedLogs).not.toContain(alice.cookie);
    expect(combinedLogs).toContain('[REDACTED]');

    await app.close();

    // Direct PostgreSQL Core CHECK & UNIQUE constraints
    await expect(
      pool.query(
        `INSERT INTO installment_purchases (owner_user_id, credit_card_id, description, total_amount_cents, total_installments, purchase_date)
         VALUES ($1, $2, '1x inválido', 1000, 1, '2026-04-05')`,
        [alice.user.id, aliceCard.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO installment_purchases (owner_user_id, credit_card_id, description, total_amount_cents, total_installments, purchase_date)
         VALUES ($1, $2, 'Centavo insuficiente', 1, 2, '2026-04-05')`,
        [alice.user.id, aliceCard.id],
      ),
    ).rejects.toThrow();

    // Duplicate (installment_purchase_id, installment_number) rejected by partial unique index
    const firstStmtId = created.installments[0]!.statementId;
    await expect(
      pool.query(
        `INSERT INTO transactions (owner_user_id, type, description, amount_cents, occurred_on, statement_id, installment_purchase_id, installment_number, total_installments)
         VALUES ($1, 'expense', 'Duplicada', 1000, '2026-04-05', $2, $3, 1, 3)`,
        [alice.user.id, firstStmtId, purchaseId],
      ),
    ).rejects.toThrow();

    // Out-of-range installment_number rejected by CHECK constraint
    await expect(
      pool.query(
        `INSERT INTO transactions (owner_user_id, type, description, amount_cents, occurred_on, statement_id, installment_purchase_id, installment_number, total_installments)
         VALUES ($1, 'expense', 'Fora do limite', 1000, '2026-04-05', $2, $3, 4, 3)`,
        [alice.user.id, firstStmtId, purchaseId],
      ),
    ).rejects.toThrow();
  });
});
