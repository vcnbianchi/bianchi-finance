import {
  ANONYMIZED_USER_LABEL,
  type CategoryDto,
  type FinancialAccountDto,
  type ShareInvitationDto,
  type SharedAuditEntryDto,
  type SharedBalancesResponse,
  type SharedTransactionViewDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { TEST_ORIGIN, registerTestUser } from '../../test/testHelpers.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('Sharing Module — NestJS + PostgreSQL Integration (Invites, SEC-04, DP-01, DP-02, Settlements, LGPD Deletion)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE settlements, transaction_shares, expense_adjustments, audit_entries, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('handles sharing lifecycle, late-signup invitation auto-binding, SEC-04 projection, and private share categories', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const stranger = await registerTestUser(app, 'Eve Stranger', 'eve@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCats = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: alice.cookie },
      })
    ).json().categories as CategoryDto[];

    const tx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Viagem Serra',
          amountCents: 15000,
          occurredOn: '2026-06-10',
          financialAccountId: aliceAcc.id,
          categoryId: aliceCats[0]!.id,
        },
      })
    ).json().transaction as TransactionDto;

    // Share with registered Bob (editor) + unregistered Carol (viewer restricted)
    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          { email: 'bob@example.com', role: 'editor', shareAmountCents: 5000 },
          {
            email: 'carol@example.com',
            role: 'viewer',
            visibilityScope: 'restricted',
            shareAmountCents: 5000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const ownerView = shareRes.json().transaction as SharedTransactionViewDto;
    expect(ownerView.viewerRole).toBe('owner');

    // Bob sees pending invitation and accepts
    const bobInvites = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: bob.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(bobInvites).toHaveLength(1);

    const bobAccept = await app.inject({
      method: 'POST',
      url: `/share-invitations/${bobInvites[0]!.shareId}/accept`,
      headers: bob.mutationHeaders,
    });
    expect(bobAccept.statusCode).toBe(200);
    const bobAcceptedView = bobAccept.json().transaction as SharedTransactionViewDto;
    expect('ownerPrivate' in bobAcceptedView).toBe(false);

    // Carol registers AFTER being invited -> UserRegisteredEvent binds her pending invitation!
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');
    const carolInvites = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: carol.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(carolInvites).toHaveLength(1);
    expect('totalAmountCents' in carolInvites[0]!).toBe(false);
    expect('participants' in carolInvites[0]!).toBe(false);

    const carolAccept = await app.inject({
      method: 'POST',
      url: `/share-invitations/${carolInvites[0]!.shareId}/accept`,
      headers: carol.mutationHeaders,
    });
    expect(carolAccept.statusCode).toBe(200);
    const carolView = carolAccept.json().transaction as SharedTransactionViewDto;
    expect(carolView.visibilityScope).toBe('restricted');
    expect('totalAmountCents' in carolView).toBe(false);
    expect('participants' in carolView).toBe(false);
    expect('ownerPrivate' in carolView).toBe(false);

    // Stranger gets 404 (anti-enumeration)
    const strangerGet = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${tx.id}`,
      headers: { cookie: stranger.cookie },
    });
    expect(strangerGet.statusCode).toBe(404);

    // Bob categorizes his private share; verify SharedTransactionGuardPort counts it & LedgerCategoryDeletedEvent reassigns it
    const bobCat = (
      await app.inject({
        method: 'POST',
        url: '/categories',
        headers: bob.mutationHeaders,
        payload: { name: 'Viagem Bob' },
      })
    ).json().category as CategoryDto;

    const bobMeta = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}/my-share`,
      headers: bob.mutationHeaders,
      payload: { categoryId: bobCat.id, privateNotes: 'Anotação privada Bob' },
    });
    expect(bobMeta.statusCode).toBe(200);
    expect(bobMeta.json().transaction.myShare.categoryId).toBe(bobCat.id);

    // Deleting Bob's category without reassignment returns 409 with transactionCount = 1
    const delCatInUse = await app.inject({
      method: 'DELETE',
      url: `/categories/${bobCat.id}`,
      headers: bob.mutationHeaders,
    });
    expect(delCatInUse.statusCode).toBe(409);
    expect(delCatInUse.json().transactionCount).toBe(1);

    // Deleting with uncategorize=true clears Bob's share category via LedgerCategoryDeletedEvent
    const delCatUncat = await app.inject({
      method: 'DELETE',
      url: `/categories/${bobCat.id}?uncategorize=true`,
      headers: bob.mutationHeaders,
    });
    expect(delCatUncat.statusCode).toBe(204);

    const bobAfterCatDel = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx.id}`,
        headers: { cookie: bob.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(bobAfterCatDel.myShare.categoryId).toBeNull();

    // Owner cannot delete an accepted shared transaction directly via DELETE /transactions/:id
    const directDelete = await app.inject({
      method: 'DELETE',
      url: `/transactions/${tx.id}`,
      headers: alice.mutationHeaders,
    });
    expect(directDelete.statusCode).toBe(409);

    await app.close();
  });

  it('enforces DP-01 reconfirmation, proportional refunds, DP-02 participant removal, and logical cancellation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Viewer', 'carol@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const tx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Aluguel Temporada',
          amountCents: 30000,
          occurredOn: '2026-06-12',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    const shared = (
      await app.inject({
        method: 'POST',
        url: `/transactions/${tx.id}/share`,
        headers: alice.mutationHeaders,
        payload: {
          splitRule: 'equal',
          ownerShareAmountCents: 10000,
          participants: [
            { email: 'bob@example.com', role: 'editor', shareAmountCents: 10000 },
            { email: 'carol@example.com', role: 'viewer', shareAmountCents: 10000 },
          ],
        },
      })
    ).json().transaction as SharedTransactionViewDto;

    // Bob and Carol accept
    for (const actor of [bob, carol]) {
      const invs = (
        await app.inject({
          method: 'GET',
          url: '/share-invitations',
          headers: { cookie: actor.cookie },
        })
      ).json().invitations as ShareInvitationDto[];
      await app.inject({
        method: 'POST',
        url: `/share-invitations/${invs[0]!.shareId}/accept`,
        headers: actor.mutationHeaders,
      });
    }

    const participants = shared.viewerRole === 'owner' ? shared.participants : [];
    const ownerShareId = participants.find((p) => p.role === 'owner')!.shareId;
    const bobShareId = participants.find((p) => p.role === 'editor')!.shareId;
    const carolShareId = participants.find((p) => p.role === 'viewer')!.shareId;

    // DP-01: Editor proposes split change -> Owner and Carol enter pending_reconfirmation
    const editorPatch = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}`,
      headers: bob.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        shares: [
          { shareId: ownerShareId, shareAmountCents: 12000 },
          { shareId: bobShareId, shareAmountCents: 8000 },
          { shareId: carolShareId, shareAmountCents: 10000 },
        ],
      },
    });
    expect(editorPatch.statusCode).toBe(200);

    const alicePendingView = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(alicePendingView.myShare.needsReconfirmation).toBe(true);
    expect(alicePendingView.myShare.confirmedShareAmountCents).toBe(10000);

    // Proportional refund blocked while pending_reconfirmation (409)
    const blockedRefund = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno antecipado',
        amountCents: 3000,
        occurredOn: '2026-06-13',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(blockedRefund.statusCode).toBe(409);

    // Alice reconfirms -> commits Owner AND Bob's held confirmedShareAmountCents!
    const aliceReconfirm = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${tx.id}/reconfirm`,
      headers: alice.mutationHeaders,
    });
    expect(aliceReconfirm.statusCode).toBe(200);
    expect(aliceReconfirm.json().transaction.myShare.confirmedShareAmountCents).toBe(12000);

    // DP-02: Create settlement linked to tx + Bob -> removing Bob is BLOCKED (409)
    const settlementRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: bob.mutationHeaders,
      payload: {
        direction: 'pay',
        counterpartyUserId: alice.user.id,
        amountCents: 2000,
        settledOn: '2026-06-14',
        transactionId: tx.id,
      },
    });
    expect(settlementRes.statusCode).toBe(201);

    const removeBobBlocked = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${tx.id}/participants/${bobShareId}`,
      headers: alice.mutationHeaders,
    });
    expect(removeBobBlocked.statusCode).toBe(409);

    // Removing unsettled Carol succeeds, absorbs Carol's share into Owner (fixed_amount), revokes Carol (404)
    const removeCarol = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${tx.id}/participants/${carolShareId}`,
      headers: alice.mutationHeaders,
    });
    expect(removeCarol.statusCode).toBe(200);
    expect(removeCarol.json().transaction.myShare.shareAmountCents).toBe(22000);

    const carolRevoked = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${tx.id}`,
      headers: { cookie: carol.cookie },
    });
    expect(carolRevoked.statusCode).toBe(404);

    // Proportional refund of R$ 30,00 on 22000 (Owner) / 8000 (Bob) -> Owner -2200, Bob -800
    const refundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Desconto proprietário imóvel',
        amountCents: 3000,
        occurredOn: '2026-06-15',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(refundRes.statusCode).toBe(201);

    const bobAfterRefund = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx.id}`,
        headers: { cookie: bob.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(bobAfterRefund.myShare.refundedShareAmountCents).toBe(800);
    expect(bobAfterRefund.myShare.netShareAmountCents).toBe(7200);

    // Cancel logically -> preserves audit and blocks edits
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${tx.id}/cancel`,
      headers: alice.mutationHeaders,
      payload: { reason: 'Reserva cancelada' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().transaction.cancellationReason).toBe('Reserva cancelada');

    const auditEntries = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx.id}/audit`,
        headers: { cookie: alice.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    expect(auditEntries.some((e) => e.action === 'refund_applied')).toBe(true);
    expect(auditEntries.some((e) => e.action === 'shared_cancelled')).toBe(true);

    await app.close();
  });

  it('reconciles participant balances without SQL views, updates bank account balances via AccountExternalFlowPort, and executes full LGPD account deletion', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Silva', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Souza', 'bob@example.com');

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

    // Alice creates private tx + shared tx R$ 100,00 (50/50 with Bob)
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Despesa Privada Alice',
        amountCents: 2000,
        occurredOn: '2026-06-09',
        financialAccountId: aliceAcc.id,
      },
    });

    const sharedTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Churrasco',
          amountCents: 10000,
          occurredOn: '2026-06-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    await app.inject({
      method: 'POST',
      url: `/transactions/${sharedTx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [{ email: 'bob@example.com', role: 'editor', shareAmountCents: 5000 }],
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

    // Check participant balances: Alice +5000, Bob -5000
    const aliceBal1 = (
      await app.inject({
        method: 'GET',
        url: '/shared-balances',
        headers: { cookie: alice.cookie },
      })
    ).json() as SharedBalancesResponse;
    expect(aliceBal1.totalReceivableCents).toBe(5000);
    expect(aliceBal1.balances[0]!.netBalanceCents).toBe(5000);

    // Bob pays R$ 30,00 from bobAcc -> Bob's balance becomes -2000, bobAcc drops from 50000 to 47000
    const settleRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: bob.mutationHeaders,
      payload: {
        direction: 'pay',
        counterpartyUserId: alice.user.id,
        amountCents: 3000,
        settledOn: '2026-06-11',
        financialAccountId: bobAcc.id,
      },
    });
    expect(settleRes.statusCode).toBe(201);
    const settlementId = settleRes.json().settlement.id as string;

    const bobAccounts = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: bob.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(bobAccounts[0]!.currentBalanceCents).toBe(47000);

    // Alice links aliceAcc to settlement -> aliceAcc rises by +3000 (100000 - 2000 - 10000 + 3000 = 91000)
    const linkAliceAcc = await app.inject({
      method: 'PATCH',
      url: `/settlements/${settlementId}/my-account`,
      headers: alice.mutationHeaders,
      payload: { financialAccountId: aliceAcc.id },
    });
    expect(linkAliceAcc.statusCode).toBe(200);
    expect(linkAliceAcc.json().settlement.myFinancialAccountId).toBe(aliceAcc.id);

    const aliceAccounts = (
      await app.inject({
        method: 'GET',
        url: '/financial-accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(aliceAccounts[0]!.currentBalanceCents).toBe(91000);

    // Alice deletes her account (SEC-10 / LGPD) -> private data purged, shared tx & settlement anonymized and preserved for Bob!
    const delAlice = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: alice.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(delAlice.statusCode).toBe(204);

    // Bob still sees shared transaction & settlement with "Usuário removido" and ZERO Alice PII!
    const bobSharedView = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${sharedTx.id}`,
        headers: { cookie: bob.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(bobSharedView.sharedBy.id).toBeNull();
    expect(bobSharedView.sharedBy.name).toBe(ANONYMIZED_USER_LABEL);
    expect(JSON.stringify(bobSharedView)).not.toContain('Alice');
    expect(JSON.stringify(bobSharedView)).not.toContain('alice@example.com');

    const bobAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${sharedTx.id}/audit`,
        headers: { cookie: bob.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    expect(bobAudit.length).toBeGreaterThan(0);
    expect(JSON.stringify(bobAudit)).not.toContain('Alice');
    expect(JSON.stringify(bobAudit)).not.toContain('alice@example.com');

    const bobBalancesAfter = (
      await app.inject({
        method: 'GET',
        url: '/shared-balances',
        headers: { cookie: bob.cookie },
      })
    ).json() as SharedBalancesResponse;
    expect(bobBalancesAfter.settlements).toHaveLength(1);
    expect(bobBalancesAfter.settlements[0]!.counterpartyName).toBe(ANONYMIZED_USER_LABEL);

    // Now Bob (final surviving participant) deletes his account -> ownerless shared tx & orphan settlement purged!
    const delBob = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: bob.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(delBob.statusCode).toBe(204);

    const [txLeft, sharesLeft, settlementsLeft, usersLeft] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM transactions'),
      pool.query('SELECT COUNT(*) FROM transaction_shares'),
      pool.query('SELECT COUNT(*) FROM settlements'),
      pool.query('SELECT COUNT(*) FROM users'),
    ]);
    expect(Number(txLeft.rows[0].count)).toBe(0);
    expect(Number(sharesLeft.rows[0].count)).toBe(0);
    expect(Number(settlementsLeft.rows[0].count)).toBe(0);
    expect(Number(usersLeft.rows[0].count)).toBe(0);

    await app.close();
  });
});
