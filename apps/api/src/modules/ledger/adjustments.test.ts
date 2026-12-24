import type {
  CategoryDto,
  CreditCardDto,
  DashboardResponse,
  ExpenseAdjustmentDto,
  FinancialAccountDto,
  SharedAuditEntryDto,
  SharedTransactionOwnerViewDto,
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

describe('Refunds & Reimbursements — Gross/Net Reconciliation, Statements, Shared Proportional Recalculation & Isolation (TASK-012)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE expense_adjustments, audit_entries, settlements, transaction_shares, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reconciles partial & full Refunds on Credit Card & Bank Account preserving original Statement entry and zero Income inflation (CA-06)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');

    const acc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Corrente', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const cats = (
      await app.inject({ method: 'GET', url: '/categories', headers: { cookie: alice.cookie } })
    ).json().categories as CategoryDto[];
    const healthCat = cats.find((c) => c.name === 'Saúde')!;
    const foodCat = cats.find((c) => c.name === 'Alimentação')!;

    // 1. Credit card expense R$ 200,00 (Alimentação)
    const cardTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Compra Loja Online',
          amountCents: 20000,
          occurredOn: '2026-04-05',
          creditCardId: card.id,
          categoryId: foodCat.id,
        },
      })
    ).json().transaction as TransactionDto;

    // Partial Refund R$ 60,00 credited to the same Statement
    const partialCardRefund = await app.inject({
      method: 'POST',
      url: `/transactions/${cardTx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno parcial item devolvido',
        amountCents: 6000,
        occurredOn: '2026-04-07',
      },
    });
    expect(partialCardRefund.statusCode).toBe(201);
    const refundDto = partialCardRefund.json().adjustment as ExpenseAdjustmentDto;
    expect(refundDto.statementId).toBe(cardTx.statementId);

    // 2. Bank account expense R$ 300,00 (Saúde) + External Reimbursement R$ 180,00 into bank account
    const bankTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Consulta Médica',
          amountCents: 30000,
          occurredOn: '2026-04-06',
          financialAccountId: acc.id,
          categoryId: healthCat.id,
        },
      })
    ).json().transaction as TransactionDto;

    const reimbRes = await app.inject({
      method: 'POST',
      url: `/transactions/${bankTx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'reimbursement',
        description: 'Reembolso Plano de Saúde',
        amountCents: 18000,
        occurredOn: '2026-04-09',
        financialAccountId: acc.id,
      },
    });
    expect(reimbRes.statusCode).toBe(201);

    // Over-refund attempt (> remaining R$ 140,00 on cardTx) MUST fail with 400!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${cardTx.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'Excedente',
            amountCents: 14001,
            occurredOn: '2026-04-08',
          },
        })
      ).statusCode,
    ).toBe(400);

    // Verify Dashboard:
    // - Bank balance: 100000 - 30000 + 18000 = 88000
    // - Monthly Income: 0 (ZERO inflation from Refund or Reimbursement!)
    // - Monthly Expense: (20000 - 6000) + (30000 - 18000) = 14000 + 12000 = 26000
    // - Original Statement charge preserved at 20000, remainingBalanceCents reduced to 14000!
    const dash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(dash.consolidatedBalanceCents).toBe(88000);
    expect(dash.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 26000,
      netBalanceCents: -26000,
    });
    expect(dash.statements[0]?.totalExpensesCents).toBe(20000);
    expect(dash.statements[0]?.remainingBalanceCents).toBe(14000);
    expect(dash.expensesByCategory).toEqual([
      { categoryId: foodCat.id, categoryName: 'Alimentação', totalExpenseCents: 14000, transactionCount: 1 },
      { categoryId: healthCat.id, categoryName: 'Saúde', totalExpenseCents: 12000, transactionCount: 1 },
    ]);

    // Verify Transactions list returns both Gross and Net amounts + net summary
    const listRes = (
      await app.inject({ method: 'GET', url: '/transactions', headers: { cookie: alice.cookie } })
    ).json() as TransactionListResponse;
    expect(listRes.summary.totalIncomeCents).toBe(0);
    expect(listRes.summary.totalExpenseCents).toBe(26000);
    const listedCard = listRes.transactions.find((t) => t.id === cardTx.id)!;
    expect(listedCard.amountCents).toBe(20000);
    expect(listedCard.refundedAmountCents).toBe(6000);
    expect(listedCard.netAmountCents).toBe(14000);

    // Remaining full refund R$ 140,00 on cardTx marks statement paid & reduces food expense to 0!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${cardTx.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'Estorno restante total',
            amountCents: 14000,
            occurredOn: '2026-04-08',
          },
        })
      ).statusCode,
    ).toBe(201);

    const dashAfterFull = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(dashAfterFull.statements[0]?.totalExpensesCents).toBe(20000);
    expect(dashAfterFull.statements[0]?.remainingBalanceCents).toBe(0);
    expect(dashAfterFull.statements[0]?.status).toBe('paid');
    expect(dashAfterFull.monthlySummary.totalExpenseCents).toBe(12000);
    expect(dashAfterFull.monthlySummary.totalIncomeCents).toBe(0);

    await app.close();
  });

  it('proportionally recalculates shared expense shares in exact cents on Refund, emits filtered Audit Entry, isolates Reimbursements, and enforces SEC-03 (CA-06)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');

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

    // Shared Expense R$ 100,00 (3334 Alice / 3333 Bob / 3333 Carol)
    const exp = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Equipe',
          amountCents: 10000,
          occurredOn: '2026-05-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    const shared = (
      await app.inject({
        method: 'POST',
        url: `/transactions/${exp.id}/share`,
        headers: alice.mutationHeaders,
        payload: {
          splitRule: 'equal',
          ownerShareAmountCents: 3334,
          participants: [
            { email: 'bob@example.com', role: 'editor', visibilityScope: 'full', shareAmountCents: 3333 },
            { email: 'carol@example.com', role: 'viewer', visibilityScope: 'restricted', shareAmountCents: 3333 },
          ],
        },
      })
    ).json().transaction as SharedTransactionOwnerViewDto;

    const bobShareId = shared.participants.find((p) => p.invitedEmail === 'bob@example.com')!.shareId;
    const carolShareId = shared.participants.find((p) => p.invitedEmail === 'carol@example.com')!.shareId;

    expect(
      (await app.inject({ method: 'POST', url: `/share-invitations/${bobShareId}/accept`, headers: bob.mutationHeaders, payload: {} })).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: 'POST', url: `/share-invitations/${carolShareId}/accept`, headers: carol.mutationHeaders, payload: {} })).statusCode,
    ).toBe(200);

    // Partial Refund of R$ 10,00 (1000 cents) -> proportionally allocates 334 Alice, 333 Bob, 333 Carol (sum = 1000 exact)!
    // Remaining net shares: Alice 3000, Bob 3000, Carol 3000!
    const refundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${exp.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno taxa de serviço',
        amountCents: 1000,
        occurredOn: '2026-05-11',
      },
    });
    expect(refundRes.statusCode).toBe(201);

    // Check Dashboard & inter-participant balances for ALL 3 participants:
    const aliceDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDash.consolidatedBalanceCents).toBe(91000); // 100000 - 10000 + 1000
    expect(aliceDash.monthlySummary.totalExpenseCents).toBe(3000);
    expect(aliceDash.monthlySummary.totalIncomeCents).toBe(0);
    expect(aliceDash.totalReceivableCents).toBe(6000); // 3000 from Bob + 3000 from Carol

    const bobDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDash.monthlySummary.totalExpenseCents).toBe(3000);
    expect(bobDash.totalPayableCents).toBe(3000);

    const carolDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: carol.cookie } })
    ).json() as DashboardResponse;
    expect(carolDash.monthlySummary.totalExpenseCents).toBe(3000);
    expect(carolDash.totalPayableCents).toBe(3000);

    // Check Audit Entry (`refund_applied`) filtered for Restricted Viewer (Carol):
    // Carol sees ONLY her own share diff (3333 -> 3000), ZERO totalAmountCents and ZERO Bob/Alice!
    const carolAudit = (
      await app.inject({ method: 'GET', url: `/shared-transactions/${exp.id}/audit`, headers: { cookie: carol.cookie } })
    ).json().entries as SharedAuditEntryDto[];
    const refundAudit = carolAudit.find((e) => e.action === 'refund_applied')!;
    expect(refundAudit).toBeDefined();
    expect(refundAudit.changes.shares).toHaveLength(1);
    expect(refundAudit.changes.shares?.[0]?.shareAmountCentsBefore).toBe(3333);
    expect(refundAudit.changes.shares?.[0]?.shareAmountCentsAfter).toBe(3000);
    expect(JSON.stringify(refundAudit)).not.toContain('totalAmountCents');
    expect(JSON.stringify(refundAudit)).not.toContain('Bob Editor');

    // External Reimbursement for Alice's own net share (R$ 10,00): reduces ONLY Alice's expense (3000 -> 2000), NOT Bob's/Carol's!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${exp.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'reimbursement',
            description: 'Reembolso empresa Alice',
            amountCents: 1000,
            occurredOn: '2026-05-12',
            financialAccountId: aliceAcc.id,
          },
        })
      ).statusCode,
    ).toBe(201);

    const aliceAfterReimb = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceAfterReimb.consolidatedBalanceCents).toBe(92000);
    expect(aliceAfterReimb.monthlySummary.totalExpenseCents).toBe(2000);
    expect(aliceAfterReimb.totalReceivableCents).toBe(6000); // Bob & Carol still owe 3000 each!

    // SEC-03 Isolation: Bob cannot create or list adjustments on Alice's expense (404);
    // Alice cannot credit Bob's financialAccountId (404); missing CSRF -> 403.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${exp.id}/adjustments`,
          headers: bob.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'IDOR',
            amountCents: 500,
            occurredOn: '2026-05-12',
          },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/transactions/${exp.id}/adjustments`,
          headers: { cookie: bob.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${exp.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'reimbursement',
            description: 'Conta alheia',
            amountCents: 500,
            occurredOn: '2026-05-12',
            financialAccountId: bobAcc.id,
          },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${exp.id}/adjustments`,
          headers: { cookie: alice.cookie, origin: TEST_ORIGIN },
          payload: {
            kind: 'refund',
            description: 'Sem CSRF',
            amountCents: 500,
            occurredOn: '2026-05-12',
          },
        })
      ).statusCode,
    ).toBe(403);

    // Refund-after-Reimbursement over-credit guard:
    // Remaining net on exp is R$ 90,00 (3000 Alice, 3000 Bob, 3000 Carol), and Alice already received R$ 10,00 reimbursement.
    // A R$ 75,00 refund would reduce Alice's share by 2500 -> leaving Alice net 500 < existing 1000 reimbursement -> MUST reject (409)!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${exp.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'Estorno excessivo pós-reembolso',
            amountCents: 7500,
            occurredOn: '2026-05-13',
          },
        })
      ).statusCode,
    ).toBe(409);

    // Sharing an already-adjusted private expense MUST be blocked (409).
    const privExp = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Compra Privada Estornada',
          amountCents: 5000,
          occurredOn: '2026-05-14',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${privExp.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'Estorno total conta',
            amountCents: 5000,
            occurredOn: '2026-05-15',
          },
        })
      ).statusCode,
    ).toBe(201);

    // GET /transactions/:id also exposes gross/net adjustment fields.
    const privDetail = (
      await app.inject({
        method: 'GET',
        url: `/transactions/${privExp.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as TransactionDto;
    expect(privDetail.refundedAmountCents).toBe(5000);
    expect(privDetail.netAmountCents).toBe(0);

    // Sharing privExp after adjustment -> 409.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${privExp.id}/share`,
          headers: alice.mutationHeaders,
          payload: {
            splitRule: 'equal',
            ownerShareAmountCents: 2500,
            participants: [
              { email: 'bob@example.com', role: 'viewer', visibilityScope: 'full', shareAmountCents: 2500 },
            ],
          },
        })
      ).statusCode,
    ).toBe(409);

    // Cross-user creditCardId IDOR on refund -> 404.
    const bobCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: bob.mutationHeaders,
        payload: { name: 'Card Bob', brand: 'mastercard', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const privExp2 = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Outra Despesa',
          amountCents: 4000,
          occurredOn: '2026-05-14',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${privExp2.id}/adjustments`,
          headers: alice.mutationHeaders,
          payload: {
            kind: 'refund',
            description: 'Tentativa cartão alheio',
            amountCents: 1000,
            occurredOn: '2026-05-15',
            creditCardId: bobCard.id,
          },
        })
      ).statusCode,
    ).toBe(404);

    await app.close();
  });
});
