import type {
  CategoryDto,
  CreditCardDto,
  DashboardResponse,
  FinancialAccountDto,
  ShareInvitationDto,
  SharedBalancesResponse,
  SharedTransactionOwnerViewDto,
  TransactionDto,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Inter-Participant Balances, Settlements & Shared Dashboard Reconciliation (TASK-011)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE audit_entries, settlements, transaction_shares, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reconciles shared credit card expense (R$ 200 -> R$ 100/100 personal, R$ 200 full statement), partial + full Settlements with ZERO Income/Expense distortion, and account privacy (CA-04, CA-05)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Participant', 'bob@example.com');
    const eve = await registerTestUser(app, 'Eve Stranger', 'eve@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Nubank Alice', type: 'checking', bankCode: 'nubank', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Visa Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Itaú Bob', type: 'checking', bankCode: 'itau', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCats = (
      await app.inject({ method: 'GET', url: '/categories', headers: { cookie: alice.cookie } })
    ).json().categories as CategoryDto[];
    const bobCats = (
      await app.inject({ method: 'GET', url: '/categories', headers: { cookie: bob.cookie } })
    ).json().categories as CategoryDto[];
    const aliceFood = aliceCats.find((c) => c.name === 'Alimentação')!;
    const bobLeisure = bobCats.find((c) => c.name === 'Lazer')!;

    // 1. Alice pays R$ 200,00 on her Credit Card and shares 50/50 with Bob.
    const expense = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Especial',
          amountCents: 20000,
          occurredOn: '2026-04-05',
          creditCardId: aliceCard.id,
          categoryId: aliceFood.id,
        },
      })
    ).json().transaction as TransactionDto;

    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${expense.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 10000,
        participants: [
          { email: 'bob@example.com', role: 'viewer', visibilityScope: 'full', shareAmountCents: 10000 },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);

    // While Bob is PENDING: Bob's Dashboard has ZERO expense and ZERO payable; Alice bears full R$ 200,00 and ZERO receivable!
    const bobDashPending = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDashPending.monthlySummary.totalExpenseCents).toBe(0);
    expect(bobDashPending.totalPayableCents).toBe(0);

    const aliceDashPending = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDashPending.monthlySummary.totalExpenseCents).toBe(20000);
    expect(aliceDashPending.totalReceivableCents).toBe(0);

    // 2. Bob accepts the invitation and assigns his OWN private category ("Lazer").
    const bobInv = (
      (await app.inject({ method: 'GET', url: '/share-invitations', headers: { cookie: bob.cookie } }))
        .json().invitations as ShareInvitationDto[]
    )[0]!;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/share-invitations/${bobInv.shareId}/accept`,
          headers: bob.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${expense.id}/my-share`,
          headers: bob.mutationHeaders,
          payload: { categoryId: bobLeisure.id },
        })
      ).statusCode,
    ).toBe(200);

    // Verify CA-04 & CA-05 reconciliation BEFORE Settlement:
    // - Alice's credit card statement preserves FULL R$ 200,00!
    // - Alice's Dashboard personal expense = R$ 100,00 (Alimentação); Receivable from Bob = R$ 100,00!
    // - Bob's Dashboard personal expense = R$ 100,00 (Lazer); Payable to Alice = R$ 100,00!
    const aliceDashAccepted = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDashAccepted.statements[0]?.totalExpensesCents).toBe(20000);
    expect(aliceDashAccepted.monthlySummary.totalExpenseCents).toBe(10000);
    expect(aliceDashAccepted.monthlySummary.totalIncomeCents).toBe(0);
    expect(aliceDashAccepted.expensesByCategory).toEqual([
      {
        categoryId: aliceFood.id,
        categoryName: 'Alimentação',
        totalExpenseCents: 10000,
        transactionCount: 1,
      },
    ]);
    expect(aliceDashAccepted.totalReceivableCents).toBe(10000);
    expect(aliceDashAccepted.totalPayableCents).toBe(0);
    expect(aliceDashAccepted.participantBalances).toEqual([
      { counterpartyUserId: bob.user.id, counterpartyName: 'Bob Participant', netBalanceCents: 10000 },
    ]);

    const bobDashAccepted = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDashAccepted.monthlySummary.totalExpenseCents).toBe(10000);
    expect(bobDashAccepted.monthlySummary.totalIncomeCents).toBe(0);
    expect(bobDashAccepted.expensesByCategory).toEqual([
      {
        categoryId: bobLeisure.id,
        categoryName: 'Lazer',
        totalExpenseCents: 10000,
        transactionCount: 1,
      },
    ]);
    expect(bobDashAccepted.totalPayableCents).toBe(10000);
    expect(bobDashAccepted.totalReceivableCents).toBe(0);
    expect(bobDashAccepted.participantBalances).toEqual([
      { counterpartyUserId: alice.user.id, counterpartyName: 'Alice Owner', netBalanceCents: -10000 },
    ]);

    // 3. Partial Settlement: Bob pays R$ 40,00 from bobAcc to Alice.
    const partialRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: bob.mutationHeaders,
      payload: {
        direction: 'pay',
        counterpartyUserId: alice.user.id,
        amountCents: 4000,
        settledOn: '2026-04-08',
        financialAccountId: bobAcc.id,
        transactionId: expense.id,
        notes: 'Primeira parte via Pix',
      },
    });
    expect(partialRes.statusCode).toBe(201);
    const partialSettlementId = partialRes.json().settlement.id as string;

    // Alice links her own receiving bank account (aliceAcc) without seeing bobAcc!
    const aliceBalancesBeforeLink = (
      await app.inject({ method: 'GET', url: '/shared-balances', headers: { cookie: alice.cookie } })
    ).json() as SharedBalancesResponse;
    expect(aliceBalancesBeforeLink.totalReceivableCents).toBe(6000);
    expect(aliceBalancesBeforeLink.settlements[0]?.myFinancialAccountId).toBeNull();
    expect(JSON.stringify(aliceBalancesBeforeLink)).not.toContain(bobAcc.id);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/settlements/${partialSettlementId}/my-account`,
          headers: alice.mutationHeaders,
          payload: { financialAccountId: aliceAcc.id },
        })
      ).statusCode,
    ).toBe(200);

    // 4. Final Settlement: Alice records receiving the remaining R$ 60,00 into aliceAcc, and Bob links bobAcc.
    const finalRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: alice.mutationHeaders,
      payload: {
        direction: 'receive',
        counterpartyUserId: bob.user.id,
        amountCents: 6000,
        settledOn: '2026-04-10',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(finalRes.statusCode).toBe(201);
    const finalSettlementId = finalRes.json().settlement.id as string;

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/settlements/${finalSettlementId}/my-account`,
          headers: bob.mutationHeaders,
          payload: { financialAccountId: bobAcc.id },
        })
      ).statusCode,
    ).toBe(200);

    // Verify FINAL reconciliation:
    // - Alice bank balance: 100000 + 4000 + 6000 = 110000
    // - Bob bank balance: 50000 - 4000 - 6000 = 40000
    // - Pending inter-participant balances = 0 for both!
    // - ZERO impact on Income (still 0) and Expense (still 10000 each)!
    const aliceDashSettled = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDashSettled.consolidatedBalanceCents).toBe(110000);
    expect(aliceDashSettled.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 10000,
      netBalanceCents: -10000,
    });
    expect(aliceDashSettled.totalReceivableCents).toBe(0);
    expect(aliceDashSettled.totalPayableCents).toBe(0);
    expect(aliceDashSettled.participantBalances).toHaveLength(0);

    const bobDashSettled = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=4', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDashSettled.consolidatedBalanceCents).toBe(40000);
    expect(bobDashSettled.monthlySummary).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 10000,
      netBalanceCents: -10000,
    });
    expect(bobDashSettled.totalReceivableCents).toBe(0);
    expect(bobDashSettled.totalPayableCents).toBe(0);

    // Anti-IDOR / anti-enumeration: Eve cannot create settlement with Alice (404) or link account to Alice/Bob settlement (404).
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: eve.mutationHeaders,
          payload: {
            direction: 'pay',
            counterpartyUserId: alice.user.id,
            amountCents: 1000,
            settledOn: '2026-04-10',
          },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/settlements/${partialSettlementId}/my-account`,
          headers: eve.mutationHeaders,
          payload: { financialAccountId: null },
        })
      ).statusCode,
    ).toBe(404);

    await app.close();
  });

  it('reconciles shared Income symmetrically and preserves DP-01 pending_reconfirmation & declined share isolation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Participant', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Decliner', 'carol@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 10000 },
      })
    ).json().account as FinancialAccountDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 20000 },
      })
    ).json().account as FinancialAccountDto;

    // 1. Shared Income R$ 300,00 received by Alice, split equally with Bob & Carol (100/100/100).
    const income = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'income',
          description: 'Freela em equipe',
          amountCents: 30000,
          occurredOn: '2026-05-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${income.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 10000,
        participants: [
          { email: 'bob@example.com', role: 'editor', visibilityScope: 'full', shareAmountCents: 10000 },
          { email: 'carol@example.com', role: 'viewer', visibilityScope: 'restricted', shareAmountCents: 10000 },
        ],
      },
    });
    const sharedIncome = shareRes.json().transaction as SharedTransactionOwnerViewDto;
    const aliceShareId = sharedIncome.participants.find((p) => p.role === 'owner')!.shareId;
    const bobShareId = sharedIncome.participants.find((p) => p.invitedEmail === 'bob@example.com')!.shareId;
    const carolShareId = sharedIncome.participants.find((p) => p.invitedEmail === 'carol@example.com')!.shareId;

    // Bob accepts; Carol declines.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/share-invitations/${bobShareId}/accept`,
          headers: bob.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/share-invitations/${carolShareId}/decline`,
          headers: carol.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    // Carol (declined) sees ZERO income and ZERO balance!
    const carolDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: carol.cookie } })
    ).json() as DashboardResponse;
    expect(carolDash.monthlySummary.totalIncomeCents).toBe(0);
    expect(carolDash.totalReceivableCents).toBe(0);

    // Alice received full R$ 300,00 in bank (10000 + 30000 = 40000), personal income = 20000 (30000 - Bob's 10000), owes Bob 10000!
    // Bob's personal income = 10000, receivable from Alice = 10000!
    const aliceDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDash.consolidatedBalanceCents).toBe(40000);
    expect(aliceDash.monthlySummary.totalIncomeCents).toBe(20000);
    expect(aliceDash.totalPayableCents).toBe(10000);

    const bobDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDash.monthlySummary.totalIncomeCents).toBe(10000);
    expect(bobDash.totalReceivableCents).toBe(10000);

    // 2. DP-01 check on live Dashboard & participant balances:
    // Alice edits total to R$ 400,00 (Alice 150, Bob 150, Carol 100) -> Bob transitions to pending_reconfirmation!
    // Bob's Dashboard income & receivable MUST remain R$ 100,00 (NOT R$ 150,00) until Bob reconfirms!
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${income.id}`,
          headers: alice.mutationHeaders,
          payload: {
            totalAmountCents: 40000,
            splitRule: 'fixed_amount',
            shares: [
              { shareId: aliceShareId, shareAmountCents: 15000 },
              { shareId: bobShareId, shareAmountCents: 15000 },
              { shareId: carolShareId, shareAmountCents: 10000 },
            ],
          },
        })
      ).statusCode,
    ).toBe(200);

    const bobDashBeforeReconfirm = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDashBeforeReconfirm.monthlySummary.totalIncomeCents).toBe(10000);
    expect(bobDashBeforeReconfirm.totalReceivableCents).toBe(10000);

    // Bob reconfirms -> NOW Bob's Dashboard income & receivable update to R$ 150,00!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/shared-transactions/${income.id}/reconfirm`,
          headers: bob.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    const bobDashAfterReconfirm = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDashAfterReconfirm.monthlySummary.totalIncomeCents).toBe(15000);
    expect(bobDashAfterReconfirm.totalReceivableCents).toBe(15000);

    // 3. Alice pays R$ 150,00 Settlement to Bob (from aliceAcc) and Bob links bobAcc -> zeroes balance, ZERO Income/Expense change!
    const settleRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: alice.mutationHeaders,
      payload: {
        direction: 'pay',
        counterpartyUserId: bob.user.id,
        amountCents: 15000,
        settledOn: '2026-05-12',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(settleRes.statusCode).toBe(201);
    const settleId = settleRes.json().settlement.id as string;

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/settlements/${settleId}/my-account`,
          headers: bob.mutationHeaders,
          payload: { financialAccountId: bobAcc.id },
        })
      ).statusCode,
    ).toBe(200);

    const aliceFinal = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceFinal.consolidatedBalanceCents).toBe(35000); // 10000 + 40000 - 15000
    expect(aliceFinal.monthlySummary.totalIncomeCents).toBe(25000); // 40000 - 15000
    expect(aliceFinal.monthlySummary.totalExpenseCents).toBe(0);
    expect(aliceFinal.totalPayableCents).toBe(0);

    const bobFinal = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=5', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobFinal.consolidatedBalanceCents).toBe(35000); // 20000 + 15000
    expect(bobFinal.monthlySummary.totalIncomeCents).toBe(15000);
    expect(bobFinal.monthlySummary.totalExpenseCents).toBe(0);
    expect(bobFinal.totalReceivableCents).toBe(0);

    await app.close();
  });

  it('enforces SEC-02/SEC-03/SEC-04 isolation on Settlements and preserves Owner balance & unaccepted shares when Editor proposes a split change (DP-01)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');
    const _dave = await registerTestUser(app, 'Dave Pending', 'dave@example.com');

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
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    // Expense R$ 300,00: Alice 100, Bob (Editor) 100, Carol (Restricted Viewer) 50, Dave (Pending) 50.
    const exp = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Viagem Grupo',
          amountCents: 30000,
          occurredOn: '2026-06-10',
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
          splitRule: 'fixed_amount',
          ownerShareAmountCents: 10000,
          participants: [
            { email: 'bob@example.com', role: 'editor', visibilityScope: 'full', shareAmountCents: 10000 },
            { email: 'carol@example.com', role: 'viewer', visibilityScope: 'restricted', shareAmountCents: 5000 },
            { email: 'dave@example.com', role: 'viewer', visibilityScope: 'full', shareAmountCents: 5000 },
          ],
        },
      })
    ).json().transaction as SharedTransactionOwnerViewDto;

    const aliceShareId = shared.participants.find((p) => p.role === 'owner')!.shareId;
    const bobShareId = shared.participants.find((p) => p.invitedEmail === 'bob@example.com')!.shareId;
    const carolShareId = shared.participants.find((p) => p.invitedEmail === 'carol@example.com')!.shareId;
    const daveShareId = shared.participants.find((p) => p.invitedEmail === 'dave@example.com')!.shareId;

    // Bob and Carol accept; Dave remains pending.
    expect(
      (await app.inject({ method: 'POST', url: `/share-invitations/${bobShareId}/accept`, headers: bob.mutationHeaders, payload: {} })).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: 'POST', url: `/share-invitations/${carolShareId}/accept`, headers: carol.mutationHeaders, payload: {} })).statusCode,
    ).toBe(200);

    // 1. SEC-04: Restricted Viewer (Carol) MUST NOT be able to settle with co-participant Bob (404)!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: carol.mutationHeaders,
          payload: {
            direction: 'pay',
            counterpartyUserId: bob.user.id,
            amountCents: 1000,
            settledOn: '2026-06-11',
          },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: carol.mutationHeaders,
          payload: {
            direction: 'pay',
            counterpartyUserId: bob.user.id,
            amountCents: 1000,
            settledOn: '2026-06-11',
            transactionId: exp.id,
          },
        })
      ).statusCode,
    ).toBe(404);

    // 2. SEC-02 & SEC-03: Missing CSRF -> 403; passing Alice's financialAccountId as Bob -> 404.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: { cookie: bob.cookie, origin: TEST_ORIGIN },
          payload: {
            direction: 'pay',
            counterpartyUserId: alice.user.id,
            amountCents: 1000,
            settledOn: '2026-06-11',
          },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: bob.mutationHeaders,
          payload: {
            direction: 'pay',
            counterpartyUserId: alice.user.id,
            amountCents: 1000,
            settledOn: '2026-06-11',
            financialAccountId: aliceAcc.id,
          },
        })
      ).statusCode,
    ).toBe(404);

    // 3. DP-01 Editor-initiated split change: Bob tries to drop his share from R$ 100 -> R$ 10 and push R$ 190 onto Alice!
    // Before Alice reconfirms:
    // - Alice's Dashboard expense MUST stay R$ 150,00 (her R$ 100 + Dave's unaccepted R$ 50)!
    // - Alice's receivable from Bob MUST stay R$ 100,00 (NOT drop to R$ 10)!
    // - Total personal expenses across Alice (150) + Bob (100) + Carol (50) = R$ 300,00 (exact conservation)!
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${exp.id}`,
          headers: bob.mutationHeaders,
          payload: {
            splitRule: 'fixed_amount',
            shares: [
              { shareId: aliceShareId, shareAmountCents: 19000 },
              { shareId: bobShareId, shareAmountCents: 1000 },
              { shareId: carolShareId, shareAmountCents: 5000 },
              { shareId: daveShareId, shareAmountCents: 5000 },
            ],
          },
        })
      ).statusCode,
    ).toBe(200);

    const aliceDashBeforeReconfirm = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=6', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDashBeforeReconfirm.monthlySummary.totalExpenseCents).toBe(15000);
    expect(aliceDashBeforeReconfirm.totalReceivableCents).toBe(15000); // 10000 from Bob + 5000 from Carol
    expect(
      aliceDashBeforeReconfirm.participantBalances.find((b) => b.counterpartyUserId === bob.user.id)?.netBalanceCents,
    ).toBe(10000);

    // Alice reconfirms -> NOW Bob's confirmed share becomes 1000, Alice's expense becomes 24000 (19000 + Dave's 5000), receivable from Bob becomes 1000!
    expect(
      (await app.inject({ method: 'POST', url: `/shared-transactions/${exp.id}/reconfirm`, headers: alice.mutationHeaders, payload: {} })).statusCode,
    ).toBe(200);

    const aliceDashAfterReconfirm = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=6', headers: { cookie: alice.cookie } })
    ).json() as DashboardResponse;
    expect(aliceDashAfterReconfirm.monthlySummary.totalExpenseCents).toBe(24000);
    expect(
      aliceDashAfterReconfirm.participantBalances.find((b) => b.counterpartyUserId === bob.user.id)?.netBalanceCents,
    ).toBe(1000);

    // 4. Bob settles R$ 10,00 -> then Alice logically cancels the shared transaction -> Settlement stays intact in bank & balance flips!
    const settleRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: bob.mutationHeaders,
      payload: {
        direction: 'pay',
        counterpartyUserId: alice.user.id,
        amountCents: 1000,
        settledOn: '2026-06-12',
        financialAccountId: bobAcc.id,
        transactionId: exp.id,
      },
    });
    expect(settleRes.statusCode).toBe(201);
    const settleId = settleRes.json().settlement.id as string;

    // Passing Bob's financialAccountId as Alice on PATCH /settlements/:id/my-account -> 404.
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/settlements/${settleId}/my-account`,
          headers: alice.mutationHeaders,
          payload: { financialAccountId: bobAcc.id },
        })
      ).statusCode,
    ).toBe(404);

    // Logical cancellation preserves the settlement: Bob now has +1000 receivable back from Alice!
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/shared-transactions/${exp.id}/cancel`,
          headers: alice.mutationHeaders,
          payload: { reason: 'Viagem adiada' },
        })
      ).statusCode,
    ).toBe(200);

    const bobAfterCancel = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=6', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobAfterCancel.monthlySummary.totalExpenseCents).toBe(0);
    expect(bobAfterCancel.totalReceivableCents).toBe(1000); // Overpayment refund owed by Alice!

    await app.close();
  });
});
