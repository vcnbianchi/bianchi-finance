import type {
  CategoryDto,
  DashboardResponse,
  FinancialAccountDto,
  ImportBatchDetailDto,
  ShareInvitationDto,
  SharedAuditEntryDto,
  SharedTransactionOwnerViewDto,
  SharedTransactionViewDto,
  TransactionDto,
  UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { PassThrough } from 'node:stream';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { loadEnv } from '../../config/env.js';
import {
  TEST_ORIGIN,
  buildMultipartPayload,
  createSyntheticTextPdf,
  registerTestUser,
} from '../../test/testHelpers.js';
import { createS3FileStorageFromEnv } from '../documents/s3FileStorage.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const env = loadEnv();
const TEST_S3_BUCKET = 'bianchi-finance-documents-test';

describe('Audit Entry, Post-Acceptance Reconfirmation (DP-01), Removal (DP-02) & Cancellation (TASK-010)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });
  const fileStorage = createS3FileStorageFromEnv(env, { bucket: TEST_S3_BUCKET });
  const uploadedKeysToCleanup = new Set<string>();

  beforeAll(async () => {
    await fileStorage.ensureBucket();
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE audit_entries, settlements, transaction_shares, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    await pool.end();
  });

  async function setupThreePersonSharedExpense(app: Awaited<ReturnType<typeof buildApp>>) {
    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');

    const aliceAccount = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Secreta Alice',
          type: 'checking',
          bankCode: 'nubank',
          initialBalanceCents: 500000,
        },
      })
    ).json().account as FinancialAccountDto;

    const aliceCategories = (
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
          description: 'Aluguel Casa Praia',
          amountCents: 30000,
          occurredOn: '2026-04-10',
          financialAccountId: aliceAccount.id,
          categoryId: aliceCategories[0]!.id,
        },
      })
    ).json().transaction as TransactionDto;

    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 10000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'editor',
            visibilityScope: 'full',
            shareAmountCents: 10000,
          },
          {
            email: 'carol@example.com',
            role: 'viewer',
            visibilityScope: 'restricted',
            shareAmountCents: 10000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const sharedTx = shareRes.json().transaction as SharedTransactionOwnerViewDto;

    // Both Bob and Carol accept their invitations.
    const bobInv = (
      (
        await app.inject({
          method: 'GET',
          url: '/share-invitations',
          headers: { cookie: bob.cookie },
        })
      ).json().invitations as ShareInvitationDto[]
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

    const carolInv = (
      (
        await app.inject({
          method: 'GET',
          url: '/share-invitations',
          headers: { cookie: carol.cookie },
        })
      ).json().invitations as ShareInvitationDto[]
    )[0]!;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/share-invitations/${carolInv.shareId}/accept`,
          headers: carol.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    return {
      alice,
      bob,
      carol,
      aliceAccount,
      aliceCategories,
      txId: tx.id,
      aliceShareId: sharedTx.participants.find((p) => p.role === 'owner')!.shareId,
      bobShareId: bobInv.shareId,
      carolShareId: carolInv.shareId,
    };
  }

  it('enforces DP-01 pending_reconfirmation on post-acceptance amount/split edit and filters Audit Entry per role/visibility (Scenario 8, SEC-04)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });

    const ctx = await setupThreePersonSharedExpense(app);

    // Owner updates private category/notes first (must NOT appear in Editor or Restricted Viewer audit logs).
    const ownerMetaRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${ctx.txId}/my-share`,
      headers: ctx.alice.mutationHeaders,
      payload: {
        categoryId: ctx.aliceCategories[1]!.id,
        privateNotes: 'Segredo absoluto da Alice',
      },
    });
    expect(ownerMetaRes.statusCode).toBe(200);

    // Editor cannot alter totalAmountCents (403).
    const editorTotalAttempt = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${ctx.txId}`,
      headers: ctx.bob.mutationHeaders,
      payload: {
        totalAmountCents: 45000,
        splitRule: 'equal',
        shares: [
          { shareId: ctx.aliceShareId, shareAmountCents: 15000 },
          { shareId: ctx.bobShareId, shareAmountCents: 15000 },
          { shareId: ctx.carolShareId, shareAmountCents: 15000 },
        ],
      },
    });
    expect(editorTotalAttempt.statusCode).toBe(403);

    // Owner alters total amount from R$ 300,00 to R$ 450,00 and updates shares -> triggers DP-01 for Bob & Carol!
    const updateRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${ctx.txId}`,
      headers: ctx.alice.mutationHeaders,
      payload: {
        description: 'Aluguel Casa Praia (reajustado)',
        totalAmountCents: 45000,
        splitRule: 'fixed_amount',
        shares: [
          { shareId: ctx.aliceShareId, shareAmountCents: 15000 },
          { shareId: ctx.bobShareId, shareAmountCents: 15000 },
          { shareId: ctx.carolShareId, shareAmountCents: 15000 },
        ],
      },
    });
    expect(updateRes.statusCode).toBe(200);

    // Bob and Carol are now in `pending_reconfirmation`, keeping `confirmedShareAmountCents` = 10000 (old balance)!
    const bobViewBefore = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${ctx.txId}`,
        headers: { cookie: ctx.bob.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(bobViewBefore.myShare.invitationStatus).toBe('pending_reconfirmation');
    expect(bobViewBefore.myShare.needsReconfirmation).toBe(true);
    expect(bobViewBefore.myShare.confirmedShareAmountCents).toBe(10000);
    expect(bobViewBefore.myShare.shareAmountCents).toBe(15000);

    // While pending_reconfirmation, Bob cannot edit shared fields until he reconfirms (403).
    const bobEditWhilePending = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${ctx.txId}`,
      headers: ctx.bob.mutationHeaders,
      payload: { description: 'Tentativa antes de reconfirmar' },
    });
    expect(bobEditWhilePending.statusCode).toBe(403);

    const carolViewBefore = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${ctx.txId}`,
        headers: { cookie: ctx.carol.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(carolViewBefore.myShare.invitationStatus).toBe('pending_reconfirmation');
    expect(carolViewBefore.myShare.confirmedShareAmountCents).toBe(10000);
    expect(carolViewBefore.myShare.shareAmountCents).toBe(15000);

    // Carol explicitly reconfirms -> transitions back to `accepted` and updates confirmedShareAmountCents to 15000!
    const carolReconfirmRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${ctx.txId}/reconfirm`,
      headers: ctx.carol.mutationHeaders,
      payload: {},
    });
    expect(carolReconfirmRes.statusCode).toBe(200);
    const carolAfter = carolReconfirmRes.json().transaction as SharedTransactionViewDto;
    expect(carolAfter.myShare.invitationStatus).toBe('accepted');
    expect(carolAfter.myShare.needsReconfirmation).toBe(false);
    expect(carolAfter.myShare.confirmedShareAmountCents).toBe(15000);

    // Check filtered Audit Entry for Owner, Editor, and Restricted Viewer (SEC-04)!
    const ownerAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${ctx.txId}/audit`,
        headers: { cookie: ctx.alice.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    expect(ownerAudit.some((e) => e.changes.ownerPrivate !== undefined)).toBe(true);
    expect(ownerAudit.some((e) => e.action === 'share_reconfirmed')).toBe(true);
    expect(ownerAudit.some((e) => e.changes.totalAmountCents?.after === 45000)).toBe(true);

    const bobAuditRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${ctx.txId}/audit`,
      headers: { cookie: ctx.bob.cookie },
    });
    expect(bobAuditRes.statusCode).toBe(200);
    const bobAudit = bobAuditRes.json().entries as SharedAuditEntryDto[];
    const bobAuditJson = JSON.stringify(bobAudit);
    expect(bobAuditJson).not.toContain('ownerPrivate');
    expect(bobAuditJson).not.toContain('Segredo absoluto da Alice');
    expect(bobAuditJson).not.toContain(ctx.aliceCategories[1]!.id);
    expect(bobAuditJson).not.toContain('alice@example.com');
    expect(bobAudit.some((e) => e.changes.totalAmountCents?.after === 45000)).toBe(true);

    const carolAuditRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${ctx.txId}/audit`,
      headers: { cookie: ctx.carol.cookie },
    });
    expect(carolAuditRes.statusCode).toBe(200);
    const carolAudit = carolAuditRes.json().entries as SharedAuditEntryDto[];
    const carolAuditJson = JSON.stringify(carolAudit);
    expect(carolAudit.length).toBeGreaterThanOrEqual(2);
    expect(carolAuditJson).not.toContain('totalAmountCents');
    expect(carolAuditJson).not.toContain('45000');
    expect(carolAuditJson).not.toContain('30000');
    expect(carolAuditJson).not.toContain('splitRule');
    expect(carolAuditJson).not.toContain('ownerPrivate');
    expect(carolAuditJson).not.toContain('Bob Editor');
    expect(carolAuditJson).not.toContain(ctx.bobShareId);
    expect(carolAuditJson).not.toContain(ctx.aliceShareId);
    expect(carolAuditJson).not.toContain('Segredo absoluto da Alice');

    // Verify PostgreSQL immutability triggers on audit_entries block direct UPDATE and direct DELETE!
    await expect(
      pool.query(`UPDATE audit_entries SET changes = '{}'::jsonb WHERE id = $1`, [
        ownerAudit[0]!.id,
      ]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      pool.query(`DELETE FROM audit_entries WHERE id = $1`, [ownerAudit[0]!.id]),
    ).rejects.toThrow(/immutable/i);

    await app.close();
  });

  it('enforces DP-02 participant removal with exact cent recalculation, immediate 404 revocation, and Settlement block (Scenario 4)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });

    const ctx = await setupThreePersonSharedExpense(app);

    // Non-owner (Editor) cannot remove participants -> 403.
    const bobRemoveAttempt = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${ctx.txId}/participants/${ctx.carolShareId}`,
      headers: ctx.bob.mutationHeaders,
    });
    expect(bobRemoveAttempt.statusCode).toBe(403);

    // Owner removes Carol (no Settlement linked) -> succeeds, recalculates Alice + Bob to sum exactly 30000!
    const removeCarolRes = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${ctx.txId}/participants/${ctx.carolShareId}`,
      headers: ctx.alice.mutationHeaders,
    });
    expect(removeCarolRes.statusCode).toBe(200);
    const afterRemoval = removeCarolRes.json().transaction as SharedTransactionOwnerViewDto;
    expect(afterRemoval.participants).toHaveLength(2);
    const sumAfterRemoval = afterRemoval.participants.reduce(
      (acc, p) => acc + p.shareAmountCents,
      0,
    );
    expect(sumAfterRemoval).toBe(30000);

    // Bob's share changed from 10000 -> 15000, so Bob transitions to pending_reconfirmation (DP-01) keeping confirmed = 10000!
    const bobAfterRemoval = afterRemoval.participants.find((p) => p.shareId === ctx.bobShareId)!;
    expect(bobAfterRemoval.shareAmountCents).toBe(15000);
    expect(bobAfterRemoval.confirmedShareAmountCents).toBe(10000);
    expect(bobAfterRemoval.invitationStatus).toBe('pending_reconfirmation');

    // Carol immediately loses ALL access -> 404 on transaction, audit history, and reconfirm!
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/shared-transactions/${ctx.txId}`,
          headers: { cookie: ctx.carol.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/shared-transactions/${ctx.txId}/audit`,
          headers: { cookie: ctx.carol.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/shared-transactions/${ctx.txId}/reconfirm`,
          headers: ctx.carol.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    // Now insert a real Settlement linked to this transaction + Bob -> DP-02 MUST block removing Bob (409)!
    await pool.query(
      `INSERT INTO settlements (payer_user_id, receiver_user_id, transaction_id, amount_cents, settled_on, created_by_user_id)
       VALUES ($1, $2, $3, $4, '2026-04-12', $1)`,
      [ctx.bob.user.id, ctx.alice.user.id, ctx.txId, 10000],
    );

    const blockedRemoveBobRes = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${ctx.txId}/participants/${ctx.bobShareId}`,
      headers: ctx.alice.mutationHeaders,
    });
    expect(blockedRemoveBobRes.statusCode).toBe(409);

    // Bob still retains access because removal was blocked.
    const bobStillAccess = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${ctx.txId}`,
      headers: { cookie: ctx.bob.cookie },
    });
    expect(bobStillAccess.statusCode).toBe(200);

    await app.close();
  });

  it('enforces logical cancellation for accepted shared transactions, notifies participants, excludes from active totals, and preserves Settlements (CA-04)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });

    const ctx = await setupThreePersonSharedExpense(app);

    // Direct hard DELETE /transactions/:id on an accepted shared transaction must be blocked (409)!
    const hardDeleteRes = await app.inject({
      method: 'DELETE',
      url: `/transactions/${ctx.txId}`,
      headers: ctx.alice.mutationHeaders,
    });
    expect(hardDeleteRes.statusCode).toBe(409);

    // Insert a linked Settlement to verify logical cancellation preserves it intact.
    const settlementInsert = await pool.query<{ id: string }>(
      `INSERT INTO settlements (payer_user_id, receiver_user_id, transaction_id, amount_cents, settled_on, created_by_user_id)
       VALUES ($1, $2, $3, $4, '2026-04-12', $1)
       RETURNING id`,
      [ctx.bob.user.id, ctx.alice.user.id, ctx.txId, 10000],
    );
    const settlementId = settlementInsert.rows[0]!.id;

    // Non-owner cannot cancel -> 403.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/shared-transactions/${ctx.txId}/cancel`,
          headers: ctx.bob.mutationHeaders,
          payload: { reason: 'Sem permissão' },
        })
      ).statusCode,
    ).toBe(403);

    // Owner cancels logically -> 200.
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${ctx.txId}/cancel`,
      headers: ctx.alice.mutationHeaders,
      payload: { reason: 'Reserva cancelada pela pousada' },
    });
    expect(cancelRes.statusCode).toBe(200);
    const cancelledView = cancelRes.json().transaction as SharedTransactionOwnerViewDto;
    expect(cancelledView.cancelledAt).not.toBeNull();
    expect(cancelledView.cancellationReason).toBe('Reserva cancelada pela pousada');

    // Participants (including restricted Viewer Carol) see cancellation notice & audit entry (without leaking totals!).
    const carolView = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${ctx.txId}`,
        headers: { cookie: ctx.carol.cookie },
      })
    ).json().transaction as SharedTransactionViewDto;
    expect(carolView.cancelledAt).not.toBeNull();
    expect(carolView.cancellationReason).toBe('Reserva cancelada pela pousada');

    const carolAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${ctx.txId}/audit`,
        headers: { cookie: ctx.carol.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    expect(carolAudit[0]?.action).toBe('shared_cancelled');
    expect(carolAudit[0]?.changes.cancelled?.after).toBe(true);
    expect(carolAudit[0]?.changes.cancelled?.reason).toBe('Reserva cancelada pela pousada');

    // Existing Settlement remains intact in DB!
    const settlementCheck = await pool.query<{ id: string; amount_cents: string }>(
      'SELECT id, amount_cents FROM settlements WHERE id = $1',
      [settlementId],
    );
    expect(settlementCheck.rows).toHaveLength(1);
    expect(Number(settlementCheck.rows[0]!.amount_cents)).toBe(10000);

    // Active Dashboard cashflow & account balance exclude the cancelled transaction!
    const dashRes = await app.inject({
      method: 'GET',
      url: '/dashboard?year=2026&month=4',
      headers: { cookie: ctx.alice.cookie },
    });
    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json() as DashboardResponse;
    expect(dash.consolidatedBalanceCents).toBe(500000);
    expect(dash.monthlySummary.totalExpenseCents).toBe(0);

    // Subsequent edits to cancelled shared transaction are rejected (409).
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${ctx.txId}`,
          headers: ctx.alice.mutationHeaders,
          payload: { description: 'Não pode editar' },
        })
      ).statusCode,
    ).toBe(409);

    await app.close();
  });

  it('triggers DP-01 reconfirmation when Editor changes split, masks removed pending invitee email, hides imported PDF provenance from restricted Viewer, and redacts SEC-09 log fields', async () => {
    const logChunks: string[] = [];
    const logStream = new PassThrough();
    logStream.on('data', (chunk: Buffer) => logChunks.push(chunk.toString('utf8')));

    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'info',
      logStream,
      allowedOrigin: TEST_ORIGIN,
    });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');

    const aliceAccount = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Alice',
          type: 'checking',
          bankCode: 'nubank',
          initialBalanceCents: 100000,
        },
      })
    ).json().account as FinancialAccountDto;

    // 1. Import a transaction from a private PDF and edit its description -> records imported audit entries.
    const multipart = buildMultipartPayload({
      fields: { documentType: 'bank_extract' },
      file: {
        filename: 'extrato-sigiloso.pdf',
        contentType: 'application/pdf',
        content: createSyntheticTextPdf([['10/04/2026 Supermercado Central -200,00']]),
      },
    });
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const docId = (uploadRes.json() as UploadImportedDocumentResponse).document.id;
    const keyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [docId],
    );
    uploadedKeysToCleanup.add(keyRow.rows[0]!.storage_key);

    const batchRes = await app.inject({
      method: 'POST',
      url: `/imported-documents/${docId}/import-batch`,
      headers: alice.mutationHeaders,
      payload: { defaultFinancialAccountId: aliceAccount.id },
    });
    expect(batchRes.statusCode).toBe(201);
    const batchDetail = batchRes.json() as ImportBatchDetailDto;

    const confirmRes = await app.inject({
      method: 'POST',
      url: `/import-batches/${batchDetail.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'task010-import-audit-key-01' },
    });
    expect(confirmRes.statusCode).toBe(200);

    const txListRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    const importedTx = (txListRes.json().transactions as TransactionDto[])[0]!;

    // Owner edits description & occurredOn of the imported transaction before sharing.
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/transactions/${importedTx.id}`,
          headers: alice.mutationHeaders,
          payload: { description: 'Mercado Compartilhado', occurredOn: '2026-04-11' },
        })
      ).statusCode,
    ).toBe(200);

    // Share with Bob (Editor), Carol (Viewer restricted), and a pending ghost invitee!
    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${importedTx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        ownerShareAmountCents: 8000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'editor',
            visibilityScope: 'full',
            shareAmountCents: 6000,
          },
          {
            email: 'carol@example.com',
            role: 'viewer',
            visibilityScope: 'restricted',
            shareAmountCents: 4000,
          },
          {
            email: 'secret-pending@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 2000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const sharedTx = shareRes.json().transaction as SharedTransactionOwnerViewDto;
    const aliceShareId = sharedTx.participants.find((p) => p.role === 'owner')!.shareId;
    const bobShareId = sharedTx.participants.find((p) => p.invitedEmail === 'bob@example.com')!.shareId;
    const carolShareId = sharedTx.participants.find((p) => p.invitedEmail === 'carol@example.com')!.shareId;
    const pendingShareId = sharedTx.participants.find(
      (p) => p.invitedEmail === 'secret-pending@example.com',
    )!.shareId;

    // Bob and Carol accept.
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
          url: `/share-invitations/${carolShareId}/accept`,
          headers: carol.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    // 2. Editor (Bob) edits the split -> Owner (Alice) and Carol MUST transition to pending_reconfirmation!
    const bobSplitEdit = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${importedTx.id}`,
      headers: bob.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        shares: [
          { shareId: aliceShareId, shareAmountCents: 9000 },
          { shareId: bobShareId, shareAmountCents: 5000 },
          { shareId: carolShareId, shareAmountCents: 4000 },
          { shareId: pendingShareId, shareAmountCents: 2000 },
        ],
      },
    });
    expect(bobSplitEdit.statusCode).toBe(200);

    const aliceViewAfterBobEdit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${importedTx.id}`,
        headers: { cookie: alice.cookie },
      })
    ).json().transaction as SharedTransactionOwnerViewDto;
    expect(aliceViewAfterBobEdit.myShare.invitationStatus).toBe('pending_reconfirmation');
    expect(aliceViewAfterBobEdit.myShare.confirmedShareAmountCents).toBe(8000);
    expect(aliceViewAfterBobEdit.myShare.shareAmountCents).toBe(9000);

    // Alice reconfirms her share -> accepted with confirmed = 9000.
    const aliceReconfirm = await app.inject({
      method: 'POST',
      url: `/shared-transactions/${importedTx.id}/reconfirm`,
      headers: alice.mutationHeaders,
      payload: {},
    });
    expect(aliceReconfirm.statusCode).toBe(200);

    // 3. Owner removes the unaccepted pending invitee -> raw email MUST NOT leak in Bob's Audit Entry!
    const removePendingRes = await app.inject({
      method: 'DELETE',
      url: `/shared-transactions/${importedTx.id}/participants/${pendingShareId}`,
      headers: alice.mutationHeaders,
    });
    expect(removePendingRes.statusCode).toBe(200);

    const bobAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${importedTx.id}/audit`,
        headers: { cookie: bob.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    const bobAuditJson = JSON.stringify(bobAudit);
    expect(bobAuditJson).not.toContain('secret-pending@example.com');
    expect(bobAuditJson).not.toContain('imported_transaction_created');
    expect(bobAuditJson).not.toContain('imported_transaction_updated');

    // 4. Restricted Viewer (Carol) MUST NOT see imported_transaction_* or participant_removed provenance!
    const carolAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${importedTx.id}/audit`,
        headers: { cookie: carol.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    const carolAuditJson = JSON.stringify(carolAudit);
    expect(carolAuditJson).not.toContain('imported_transaction_created');
    expect(carolAuditJson).not.toContain('imported_transaction_updated');
    expect(carolAuditJson).not.toContain('participant_removed');
    expect(carolAuditJson).not.toContain('secret-pending@example.com');

    // Owner DOES see the imported_transaction_created and imported_transaction_updated audit entries.
    const ownerAudit = (
      await app.inject({
        method: 'GET',
        url: `/shared-transactions/${importedTx.id}/audit`,
        headers: { cookie: alice.cookie },
      })
    ).json().entries as SharedAuditEntryDto[];
    expect(ownerAudit.some((e) => e.action === 'imported_transaction_created')).toBe(true);
    expect(ownerAudit.some((e) => e.action === 'imported_transaction_updated')).toBe(true);

    // 5. SEC-09 logger redaction check for new TASK-010 sensitive keys.
    app.log.info(
      {
        cancellationReason: 'Motivo ultra confidencial 999',
        reason: 'Outro motivo privado 888',
        confirmedShareAmountCents: 987654,
        changes: { description: { before: 'Segredo A', after: 'Segredo B' } },
      },
      'task010 redaction check',
    );
    const logs = logChunks.join('');
    expect(logs).not.toContain('Motivo ultra confidencial 999');
    expect(logs).not.toContain('Outro motivo privado 888');
    expect(logs).not.toContain('987654');
    expect(logs).not.toContain('Segredo A');

    await app.close();
  });
});
