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
  process.env.DATABASE_TEST_URL ?? 'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('TransactionShares & Settlements — NestJS + PostgreSQL Integration (Invites, SEC-04, DP-01, DP-02, Settlements, LGPD Deletion)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE settlements, transaction_shares, expense_adjustments, audit, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, cards, accounts, categories, sessions, users CASCADE',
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
        url: '/accounts',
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

    // Bob categorizes his private share; verify CategoryUsageRegistry counts it & CategoryDeletedEvent reassigns it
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

    // Deleting Bob's category without reassignment returns 409 CATEGORY_IN_USE with details.transactionCount = 1
    const delCatInUse = await app.inject({
      method: 'DELETE',
      url: `/categories/${bobCat.id}`,
      headers: bob.mutationHeaders,
    });
    expect(delCatInUse.statusCode).toBe(409);
    expect(delCatInUse.json().code).toBe('CATEGORY_IN_USE');
    expect(delCatInUse.json().details).toEqual({ transactionCount: 1 });
    expect(delCatInUse.json().requestId).toBeTruthy();

    // Deleting with uncategorize=true clears Bob's share category via CategoryDeletedEvent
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

  it('enforces DP-01 reconfirmation, proportional refunds, DP-02 participant removal via ParticipantRemovalGuardRegistry, and logical cancellation', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Viewer', 'carol@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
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

  it('reconciles participant balances without SQL views, updates bank account balances via AccountBalanceFlowRegistry, and executes full LGPD account deletion', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Silva', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Souza', 'bob@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 50000 },
      })
    ).json().account as FinancialAccountDto;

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
        url: '/accounts',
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
        url: '/accounts',
        headers: { cookie: alice.cookie },
      })
    ).json().accounts as FinancialAccountDto[];
    expect(aliceAccounts[0]!.currentBalanceCents).toBe(91000);

    // Alice deletes her account (SEC-10 / LGPD)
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

    // Bob (final surviving participant) deletes his account -> ownerless shared tx & orphan settlement purged!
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

  it('prevents duplicate transaction sharing and settlements via Idempotency-Key (including concurrent retries)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Share Idem', 'alice-share-idem@example.com');
    const bob = await registerTestUser(app, 'Bob Share Idem', 'bob-share-idem@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Alice', type: 'checking', bankCode: 'itau', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const tx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Idempotente',
          amountCents: 10000,
          occurredOn: '2026-06-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    // Concurrent retry on POST /transactions/:id/share returns identical shared view instead of 409 TRANSACTION_ALREADY_SHARED
    const sharePayload = {
      splitRule: 'equal',
      ownerShareAmountCents: 5000,
      participants: [{ email: 'bob-share-idem@example.com', role: 'editor', shareAmountCents: 5000 }],
    };
    const [shareRes1, shareRes2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/transactions/${tx.id}/share`,
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-share-0001' },
        payload: sharePayload,
      }),
      app.inject({
        method: 'POST',
        url: `/transactions/${tx.id}/share`,
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-share-0001' },
        payload: sharePayload,
      }),
    ]);
    expect(shareRes1.statusCode).toBe(201);
    expect(shareRes2.statusCode).toBe(201);
    expect((shareRes2.json().transaction as SharedTransactionViewDto).id).toBe(tx.id);

    // Bob accepts invite so settlement is allowed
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

    // Concurrent retry on POST /settlements creates exactly 1 settlement
    const settlementPayload = {
      direction: 'receive',
      counterpartyUserId: bob.user.id,
      amountCents: 5000,
      settledOn: '2026-06-12',
      financialAccountId: aliceAcc.id,
      notes: 'Pix do jantar',
    };
    const [settleRes1, settleRes2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/settlements',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-settle-0001' },
        payload: settlementPayload,
      }),
      app.inject({
        method: 'POST',
        url: '/settlements',
        headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-settle-0001' },
        payload: settlementPayload,
      }),
    ]);
    expect(settleRes1.statusCode).toBe(201);
    expect(settleRes2.statusCode).toBe(201);
    expect(settleRes2.json().settlement.id).toBe(settleRes1.json().settlement.id);

    const balances = (
      await app.inject({
        method: 'GET',
        url: '/shared-balances',
        headers: { cookie: alice.cookie },
      })
    ).json() as SharedBalancesResponse;
    expect(balances.settlements).toHaveLength(1);
    expect(balances.totalReceivableCents).toBe(0);

    // Reusing settlement key with divergent amount -> 409 IDEMPOTENCY_KEY_CONFLICT
    const conflictSettleRes = await app.inject({
      method: 'POST',
      url: '/settlements',
      headers: { ...alice.mutationHeaders, 'idempotency-key': 'idem-settle-0001' },
      payload: { ...settlementPayload, amountCents: 1000 },
    });
    expect(conflictSettleRes.statusCode).toBe(409);
    expect(conflictSettleRes.json().code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    await app.close();
  });

  it('detects concurrent edits on shared transactions (Owner vs Editor, participant removal, and cancellation) via optimistic version locking', async () => {
    const app = await buildApp({ pool, logLevel: 'silent', allowedOrigin: TEST_ORIGIN });
    const alice = await registerTestUser(app, 'Alice Lock', 'alice-lock@example.com');
    const bob = await registerTestUser(app, 'Bob Lock', 'bob-lock@example.com');

    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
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
          description: 'Aluguel Compartilhado',
          amountCents: 200000,
          occurredOn: '2026-06-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto & { version?: number };
    expect(tx.version).toBe(1);

    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 100000,
        participants: [{ email: 'bob-lock@example.com', role: 'editor', shareAmountCents: 100000 }],
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const sharedAfterCreate = shareRes.json().transaction as SharedTransactionViewDto & { version?: number };
    expect(sharedAfterCreate.version).toBe(2);

    const bobInvites = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: bob.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    const bobAcceptRes = await app.inject({
      method: 'POST',
      url: `/share-invitations/${bobInvites[0]!.shareId}/accept`,
      headers: bob.mutationHeaders,
    });
    expect(bobAcceptRes.statusCode).toBe(200);
    const bobAccepted = bobAcceptRes.json().transaction as SharedTransactionViewDto & { version?: number };
    const versionAfterAccept = bobAccepted.version!;
    expect(versionAfterAccept).toBe(3);

    // Alice saves first with expectedVersion = 3 -> version becomes 4
    const aliceEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Aluguel Junho (Alice)', expectedVersion: versionAfterAccept },
    });
    expect(aliceEditRes.statusCode).toBe(200);
    expect((aliceEditRes.json().transaction as SharedTransactionViewDto & { version?: number }).version).toBe(4);

    // Bob tries to save with stale expectedVersion = 3 -> 409 VERSION_CONFLICT
    const bobStaleEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}`,
      headers: bob.mutationHeaders,
      payload: { description: 'Aluguel Junho (Bob Stale)', expectedVersion: versionAfterAccept },
    });
    expect(bobStaleEditRes.statusCode).toBe(409);
    expect(bobStaleEditRes.json().code).toBe('VERSION_CONFLICT');
    expect(bobStaleEditRes.json().details).toEqual({
      expectedVersion: versionAfterAccept,
      currentVersion: 4,
    });

    // Bob reloads and saves with expectedVersion = 4 -> succeeds (version becomes 5)
    const bobReloaded = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx.id}`,
        headers: { cookie: bob.cookie },
      })
    ).json().transaction as SharedTransactionViewDto & { version?: number };
    expect(bobReloaded.version).toBe(4);
    expect(bobReloaded.description).toBe('Aluguel Junho (Alice)');

    const bobFreshEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}`,
      headers: bob.mutationHeaders,
      payload: { description: 'Aluguel Junho (Bob Atualizado)', expectedVersion: 4 },
    });
    expect(bobFreshEditRes.statusCode).toBe(200);
    expect((bobFreshEditRes.json().transaction as SharedTransactionViewDto & { version?: number }).version).toBe(5);

    // Owner tries to cancel with stale expectedVersion = 4 -> 409 VERSION_CONFLICT
    const staleCancelRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${tx.id}/cancel`,
      headers: alice.mutationHeaders,
      payload: { reason: 'Cancelamento obsoleto', expectedVersion: 4 },
    });
    expect(staleCancelRes.statusCode).toBe(409);
    expect(staleCancelRes.json().code).toBe('VERSION_CONFLICT');

    // Owner tries to remove participant with stale expectedVersion = 4 -> 409 VERSION_CONFLICT
    const bobShareId = bobInvites[0]!.shareId;
    const staleRemoveRes = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${tx.id}/participants/${bobShareId}`,
      headers: alice.mutationHeaders,
      payload: { expectedVersion: 4 },
    });
    expect(staleRemoveRes.statusCode).toBe(409);
    expect(staleRemoveRes.json().code).toBe('VERSION_CONFLICT');

    // Owner removes participant with fresh expectedVersion = 5 -> succeeds (version becomes 6)
    const freshRemoveRes = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${tx.id}/participants/${bobShareId}`,
      headers: alice.mutationHeaders,
      payload: { expectedVersion: 5 },
    });
    expect(freshRemoveRes.statusCode).toBe(200);
    expect((freshRemoveRes.json().transaction as SharedTransactionViewDto & { version?: number }).version).toBe(6);

    // Owner editing private metadata via /my-share does NOT bump shared version
    const ownerMyShareRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}/my-share`,
      headers: alice.mutationHeaders,
      payload: { privateNotes: 'Nota estritamente privada' },
    });
    expect(ownerMyShareRes.statusCode).toBe(200);
    expect((ownerMyShareRes.json().transaction as SharedTransactionViewDto).version).toBe(6);

    // Second shared transaction to verify: Viewer gets 403 before 409, reconfirm checks expectedVersion, and refund bumps version
    const carol = await registerTestUser(app, 'Carol Viewer Lock', 'carol-lock@example.com');
    const tx2 = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Reconfirmacao',
          amountCents: 10000,
          occurredOn: '2026-06-11',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    const share2Res = await app.inject({
      method: 'POST',
      url: `/transactions/${tx2.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [{ email: 'carol-lock@example.com', role: 'viewer', shareAmountCents: 5000 }],
      },
    });
    expect(share2Res.statusCode).toBe(201);
    const carolInvites = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: carol.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    const carolAccept = (
      await app.inject({
        method: 'POST',
        url: `/share-invitations/${carolInvites[0]!.shareId}/accept`,
        headers: carol.mutationHeaders,
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(carolAccept.version).toBe(3);

    // Unauthorized Viewer sending stale expectedVersion gets 403 (never leaks currentVersion via 409)
    const viewerEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx2.id}`,
      headers: carol.mutationHeaders,
      payload: { description: 'Tentativa Viewer', expectedVersion: 1 },
    });
    expect(viewerEditRes.statusCode).toBe(403);
    expect(viewerEditRes.json().code).toBe('SHARED_EDIT_FORBIDDEN');

    // Proportional refund bumps shared version (3 -> 4)
    const refundRes = await app.inject({
      method: 'POST',
      url: `/transactions/${tx2.id}/adjustments`,
      headers: alice.mutationHeaders,
      payload: {
        kind: 'refund',
        description: 'Estorno parcial compartilhado',
        amountCents: 2000,
        occurredOn: '2026-06-12',
        financialAccountId: aliceAcc.id,
      },
    });
    expect(refundRes.statusCode).toBe(201);

    const staleAfterRefund = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx2.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Apos estorno sem recarregar', expectedVersion: 3 },
    });
    expect(staleAfterRefund.statusCode).toBe(409);
    expect(staleAfterRefund.json().code).toBe('VERSION_CONFLICT');
    expect(staleAfterRefund.json().details).toEqual({ expectedVersion: 3, currentVersion: 4 });

    // Owner changes split (version 4 -> 5) putting Carol in pending_reconfirmation; then changes description (5 -> 6)
    const ownerView4 = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${tx2.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(ownerView4.version).toBe(4);
    if (ownerView4.viewerRole !== 'owner') throw new Error('Expected owner view');
    const ownerShareId = ownerView4.participants.find((p) => p.role === 'owner')!.shareId;
    const carolShareId = ownerView4.participants.find((p) => p.role === 'viewer')!.shareId;

    const splitChangeRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx2.id}`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        shares: [
          { shareId: ownerShareId, shareAmountCents: 4000 },
          { shareId: carolShareId, shareAmountCents: 6000 },
        ],
        expectedVersion: 4,
      },
    });
    expect(splitChangeRes.statusCode).toBe(200);
    expect((splitChangeRes.json().transaction as SharedTransactionViewDto).version).toBe(5);

    const secondEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx2.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Jantar Alterado Novamente', expectedVersion: 5 },
    });
    expect(secondEditRes.statusCode).toBe(200);
    expect((secondEditRes.json().transaction as SharedTransactionViewDto).version).toBe(6);

    // Carol tries to reconfirm with stale version 5 -> 409 VERSION_CONFLICT
    const staleReconfirmRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${tx2.id}/reconfirm`,
      headers: carol.mutationHeaders,
      payload: { expectedVersion: 5 },
    });
    expect(staleReconfirmRes.statusCode).toBe(409);
    expect(staleReconfirmRes.json().code).toBe('VERSION_CONFLICT');

    // Carol reconfirms with fresh version 6 -> succeeds (version becomes 7)
    const freshReconfirmRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${tx2.id}/reconfirm`,
      headers: carol.mutationHeaders,
      payload: { expectedVersion: 6 },
    });
    expect(freshReconfirmRes.statusCode).toBe(200);
    expect((freshReconfirmRes.json().transaction as SharedTransactionViewDto).version).toBe(7);

    await app.close();
  });
});
