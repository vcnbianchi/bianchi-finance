import type {
  CategoryDto,
  FinancialAccountDto,
  ShareInvitationDto,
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
  createMinimalValidPdf,
  registerTestUser,
} from '../../test/testHelpers.js';
import { createS3FileStorageFromEnv } from '../documents/s3FileStorage.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const env = loadEnv();
const TEST_S3_BUCKET = 'bianchi-finance-documents-test';

describe('Shared Transactions, Share Invitations, Split Rules & Field Projector (TASK-009)', () => {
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
      'TRUNCATE TABLE transaction_shares, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    await pool.end();
  });

  it('enforces consent, anti-enumeration, auto-linking, and strict SEC-04 field projection across Owner, Editor, Restricted Viewer, and PDF access (CA-04, Scenarios 2 & 3)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });

    const alice = await registerTestUser(app, 'Alice Owner', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob Editor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol Restricted', 'carol@example.com');
    const frank = await registerTestUser(app, 'Frank FullViewer', 'frank@example.com');
    const eve = await registerTestUser(app, 'Eve Stranger', 'eve@example.com');

    // Alice creates account, category, uploads a private PDF, and creates an expense linked to that PDF + private notes.
    const aliceAccount = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Secreta Alice',
          type: 'checking',
          bankCode: 'nubank',
          initialBalanceCents: 200000,
        },
      })
    ).json().account as FinancialAccountDto;

    const aliceCategory = (
      (
        await app.inject({
          method: 'GET',
          url: '/categories',
          headers: { cookie: alice.cookie },
        })
      ).json().categories as CategoryDto[]
    )[0]!;

    const multipart = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: 'cupom-jantar.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf('Cupom Jantar Alice'),
      },
    });
    const docUpload = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(docUpload.statusCode).toBe(201);
    const aliceDocId = (docUpload.json() as UploadImportedDocumentResponse).document.id;
    const docKeyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [aliceDocId],
    );
    uploadedKeysToCleanup.add(docKeyRow.rows[0]!.storage_key);

    const txRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Jantar de Aniversário',
        amountCents: 10000,
        occurredOn: '2026-03-15',
        financialAccountId: aliceAccount.id,
        categoryId: aliceCategory.id,
      },
    });
    expect(txRes.statusCode).toBe(201);
    const aliceTx = txRes.json().transaction as TransactionDto;

    // Attach PDF and Owner private notes to the transaction to test strict non-leakage (Scenario 3).
    await pool.query(
      'UPDATE transactions SET imported_document_id = $1, private_notes = $2 WHERE id = $3',
      [aliceDocId, 'NOTA_PRIVADA_DO_OWNER_ALICE', aliceTx.id],
    );

    // Alice shares with Bob (Editor), Carol (Viewer restricted), Frank (Viewer full), and Dave (UNREGISTERED, Viewer full).
    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${aliceTx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        ownerShareAmountCents: 2000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'editor',
            visibilityScope: 'full',
            shareAmountCents: 3000,
          },
          {
            email: 'carol@example.com',
            role: 'viewer',
            visibilityScope: 'restricted',
            shareAmountCents: 2500,
          },
          {
            email: 'frank@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 1500,
          },
          {
            email: 'dave@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 1000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const ownerShared = shareRes.json().transaction as SharedTransactionOwnerViewDto;

    // Anti-enumeration check (Scenario 2): registered pending Bob and unregistered pending Dave have indistinguishable shapes.
    const pendingBob = ownerShared.participants.find((p) => p.invitedEmail === 'bob@example.com')!;
    const pendingDave = ownerShared.participants.find((p) => p.invitedEmail === 'dave@example.com')!;
    expect(pendingBob.displayName).toBe('bob@example.com');
    expect(pendingDave.displayName).toBe('dave@example.com');
    expect(JSON.stringify(ownerShared)).not.toContain('Bob Editor');
    expect(JSON.stringify(ownerShared)).not.toContain('Carol Restricted');
    expect('participantUserId' in pendingBob).toBe(false);
    expect('participantUserId' in pendingDave).toBe(false);

    // Before accepting: Bob and Carol do NOT see the transaction in /shared-transactions and get 404 on direct GET.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/shared-transactions',
          headers: { cookie: bob.cookie },
        })
      ).json().transactions,
    ).toHaveLength(0);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/shared-transactions/${aliceTx.id}`,
          headers: { cookie: bob.cookie },
        })
      ).statusCode,
    ).toBe(404);

    // Pending Share Invitations strictly respect visibilityScope.
    const bobInvitations = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: bob.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(bobInvitations).toHaveLength(1);
    expect(bobInvitations[0]!.visibilityScope).toBe('full');
    expect(JSON.stringify(bobInvitations[0])).not.toContain(aliceAccount.id);
    expect(JSON.stringify(bobInvitations[0])).not.toContain(aliceDocId);

    const carolInvitations = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: carol.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(carolInvitations).toHaveLength(1);
    expect(carolInvitations[0]!.visibilityScope).toBe('restricted');
    expect('totalAmountCents' in carolInvitations[0]!).toBe(false);
    expect('participants' in carolInvitations[0]!).toBe(false);

    // Dave registers AFTER the invite was sent -> auto-linked to his pending invitation, then declines it!
    const dave = await registerTestUser(app, 'Dave Newcomer', 'dave@example.com');
    const daveInvitations = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: dave.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(daveInvitations).toHaveLength(1);

    const declineRes = await app.inject({
      method: 'POST',
      url: `/share-invitations/${daveInvitations[0]!.shareId}/decline`,
      headers: dave.mutationHeaders,
      payload: {},
    });
    expect(declineRes.statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/shared-transactions',
          headers: { cookie: dave.cookie },
        })
      ).json().transactions,
    ).toHaveLength(0);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/shared-transactions/${aliceTx.id}`,
          headers: { cookie: dave.cookie },
        })
      ).statusCode,
    ).toBe(404);

    // Bob (Editor), Carol (Viewer restricted), and Frank (Viewer full) accept their invitations.
    const frankInvitations = (
      await app.inject({
        method: 'GET',
        url: '/share-invitations',
        headers: { cookie: frank.cookie },
      })
    ).json().invitations as ShareInvitationDto[];
    expect(frankInvitations).toHaveLength(1);

    const bobAccept = await app.inject({
      method: 'POST',
      url: `/share-invitations/${bobInvitations[0]!.shareId}/accept`,
      headers: bob.mutationHeaders,
      payload: {},
    });
    expect(bobAccept.statusCode).toBe(200);

    const carolAccept = await app.inject({
      method: 'POST',
      url: `/share-invitations/${carolInvitations[0]!.shareId}/accept`,
      headers: carol.mutationHeaders,
      payload: {},
    });
    expect(carolAccept.statusCode).toBe(200);

    const frankAccept = await app.inject({
      method: 'POST',
      url: `/share-invitations/${frankInvitations[0]!.shareId}/accept`,
      headers: frank.mutationHeaders,
      payload: {},
    });
    expect(frankAccept.statusCode).toBe(200);

    // Accepted Viewer (full) Frank sees totalAmountCents & participants, ZERO Owner private fields, and gets 403 on shared edit.
    const frankViewRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: { cookie: frank.cookie },
    });
    expect(frankViewRes.statusCode).toBe(200);
    const frankView = frankViewRes.json().transaction as SharedTransactionViewDto;
    const frankJson = JSON.stringify(frankView);
    expect(frankView.viewerRole).toBe('viewer');
    expect(frankView.visibilityScope).toBe('full');
    expect('totalAmountCents' in frankView).toBe(true);
    expect('participants' in frankView).toBe(true);
    expect('ownerPrivate' in frankView).toBe(false);
    expect(frankJson).not.toContain(aliceAccount.id);
    expect(frankJson).not.toContain(aliceDocId);
    expect(frankJson).not.toContain('NOTA_PRIVADA_DO_OWNER_ALICE');

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${aliceTx.id}`,
          headers: frank.mutationHeaders,
          payload: { description: 'Tentativa Viewer Full' },
        })
      ).statusCode,
    ).toBe(403);

    // SEC-04 & Scenario 3 — Inspect Editor Bob's payload: ZERO Owner private fields, and 404 on Alice's PDF!
    const bobViewRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: { cookie: bob.cookie },
    });
    expect(bobViewRes.statusCode).toBe(200);
    const bobView = bobViewRes.json().transaction as SharedTransactionViewDto;
    const bobJson = JSON.stringify(bobView);
    expect(bobView.viewerRole).toBe('editor');
    expect('totalAmountCents' in bobView).toBe(true);
    expect('ownerPrivate' in bobView).toBe(false);
    expect('financialAccountId' in bobView).toBe(false);
    expect('creditCardId' in bobView).toBe(false);
    expect('importedDocumentId' in bobView).toBe(false);
    expect(bobJson).not.toContain(aliceAccount.id);
    expect(bobJson).not.toContain(aliceCategory.id);
    expect(bobJson).not.toContain(aliceDocId);
    expect(bobJson).not.toContain('NOTA_PRIVADA_DO_OWNER_ALICE');

    const bobPdfAttempt = await app.inject({
      method: 'GET',
      url: `/imported-documents/${aliceDocId}/download`,
      headers: { cookie: bob.cookie },
    });
    expect(bobPdfAttempt.statusCode).toBe(404);

    // SEC-04 — Inspect Restricted Viewer Carol's payload: ZERO totalAmountCents, participants, splitRule, or Owner private fields!
    const carolViewRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: { cookie: carol.cookie },
    });
    expect(carolViewRes.statusCode).toBe(200);
    const carolView = carolViewRes.json().transaction as SharedTransactionViewDto;
    const carolJson = JSON.stringify(carolView);
    expect(carolView.viewerRole).toBe('viewer');
    expect(carolView.visibilityScope).toBe('restricted');
    expect(carolView.myShare.shareAmountCents).toBe(2500);
    expect('totalAmountCents' in carolView).toBe(false);
    expect('splitRule' in carolView).toBe(false);
    expect('participants' in carolView).toBe(false);
    expect('ownerPrivate' in carolView).toBe(false);
    expect(carolJson).not.toContain('10000');
    expect(carolJson).not.toContain('Bob Editor');
    expect(carolJson).not.toContain(aliceAccount.id);
    expect(carolJson).not.toContain(aliceDocId);
    expect(carolJson).not.toContain('NOTA_PRIVADA_DO_OWNER_ALICE');

    // Unrelated stranger Eve gets 404 on GET and PATCH.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/shared-transactions/${aliceTx.id}`,
          headers: { cookie: eve.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${aliceTx.id}`,
          headers: eve.mutationHeaders,
          payload: { description: 'Hacked' },
        })
      ).statusCode,
    ).toBe(404);

    // Viewer Carol gets 403 on shared fields edit, but 200 on her own private category + notes (CA-04).
    const carolSharedEdit = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: carol.mutationHeaders,
      payload: { description: 'Tentativa Viewer' },
    });
    expect(carolSharedEdit.statusCode).toBe(403);

    const carolCategory = (
      (
        await app.inject({
          method: 'GET',
          url: '/categories',
          headers: { cookie: carol.cookie },
        })
      ).json().categories as CategoryDto[]
    )[0]!;

    const carolPrivateEdit = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${aliceTx.id}/my-share`,
      headers: carol.mutationHeaders,
      payload: {
        categoryId: carolCategory.id,
        privateNotes: 'Minha anotação pessoal da Carol',
      },
    });
    expect(carolPrivateEdit.statusCode).toBe(200);
    expect(carolPrivateEdit.json().transaction.myShare.categoryId).toBe(carolCategory.id);
    expect(carolPrivateEdit.json().transaction.myShare.privateNotes).toBe(
      'Minha anotação pessoal da Carol',
    );

    // Carol cannot assign Alice's category to her share (404).
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/shared-transactions/${aliceTx.id}/my-share`,
          headers: carol.mutationHeaders,
          payload: { categoryId: aliceCategory.id },
        })
      ).statusCode,
    ).toBe(404);

    // Editor Bob CAN edit shared description & split (exact cent sum), and Alice/Carol see the updated shared fields while Carol stays restricted.
    const bobFullParticipants = (bobView as Extract<SharedTransactionViewDto, { visibilityScope: 'full' }>)
      .participants;
    const updatedShares = bobFullParticipants.map((p) => ({
      shareId: p.shareId,
      shareAmountCents: p.shareAmountCents,
    }));
    const bobEditRes = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: bob.mutationHeaders,
      payload: {
        description: 'Jantar Editado pelo Editor',
        splitRule: 'fixed_amount',
        shares: updatedShares,
      },
    });
    expect(bobEditRes.statusCode).toBe(200);
    expect(bobEditRes.json().transaction.description).toBe('Jantar Editado pelo Editor');

    // Alice's view still never contains Carol's private notes.
    const aliceAfter = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: { cookie: alice.cookie },
    });
    expect(aliceAfter.json().transaction.description).toBe('Jantar Editado pelo Editor');
    expect(JSON.stringify(aliceAfter.json())).not.toContain('Minha anotação pessoal da Carol');

    // Ledger guards: PATCH /transactions/:id blocks amount/type change on shared tx (409) and syncs Owner categoryId.
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/transactions/${aliceTx.id}`,
          headers: alice.mutationHeaders,
          payload: { amountCents: 99999 },
        })
      ).statusCode,
    ).toBe(409);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/transactions/${aliceTx.id}`,
          headers: alice.mutationHeaders,
          payload: { type: 'transfer' },
        })
      ).statusCode,
    ).toBe(409);

    // Category deletion protection for private Transaction Share categories: 409 without replacement, reassigns with replacement!
    const carolCategories = (
      await app.inject({
        method: 'GET',
        url: '/categories',
        headers: { cookie: carol.cookie },
      })
    ).json().categories as CategoryDto[];
    const carolReplacementCat = carolCategories.find((c) => c.id !== carolCategory.id)!;

    const deleteInUseNoReplace = await app.inject({
      method: 'DELETE',
      url: `/categories/${carolCategory.id}`,
      headers: carol.mutationHeaders,
    });
    expect(deleteInUseNoReplace.statusCode).toBe(409);

    const deleteWithReplace = await app.inject({
      method: 'DELETE',
      url: `/categories/${carolCategory.id}?replacementCategoryId=${carolReplacementCat.id}`,
      headers: carol.mutationHeaders,
    });
    expect(deleteWithReplace.statusCode).toBe(204);

    const carolAfterCatDelete = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceTx.id}`,
      headers: { cookie: carol.cookie },
    });
    expect(carolAfterCatDelete.json().transaction.myShare.categoryId).toBe(carolReplacementCat.id);

    await app.close();
  });

  it('rejects mismatched Split Rule cent sums, enforces CSRF (SEC-02), PostgreSQL constraints, and log redaction (SEC-09)', async () => {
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
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const account = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Principal',
          type: 'checking',
          bankCode: 'itau',
          initialBalanceCents: 100000,
        },
      })
    ).json().account as FinancialAccountDto;

    const tx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Mercado Mensal',
          amountCents: 10000,
          occurredOn: '2026-03-10',
          financialAccountId: account.id,
        },
      })
    ).json().transaction as TransactionDto;

    // 1. Sum != totalAmountCents -> 400
    const badSum = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'fixed_amount',
        ownerShareAmountCents: 5000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 4999,
          },
        ],
      },
    });
    expect(badSum.statusCode).toBe(400);
    expect(badSum.json().error).toContain('exatamente igual');

    // 2. Editor cannot be restricted -> 400
    const badScope = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'editor',
            visibilityScope: 'restricted',
            shareAmountCents: 5000,
          },
        ],
      },
    });
    expect(badScope.statusCode).toBe(400);

    // 3. Missing CSRF token -> 403 (SEC-02)
    const noCsrf = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: { cookie: alice.cookie, origin: TEST_ORIGIN },
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          { email: 'bob@example.com', role: 'viewer', shareAmountCents: 5000 },
        ],
      },
    });
    expect(noCsrf.statusCode).toBe(403);

    // 4. Valid percentage split succeeds (201) + private notes redaction check (SEC-09).
    const validPct = await app.inject({
      method: 'POST',
      url: `/transactions/${tx.id}/share`,
      headers: alice.mutationHeaders,
      payload: {
        splitRule: 'percentage',
        ownerShareAmountCents: 6000,
        ownerSharePercentageBps: 6000,
        participants: [
          {
            email: 'bob@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 4000,
            sharePercentageBps: 4000,
          },
        ],
      },
    });
    expect(validPct.statusCode).toBe(201);

    const secretNoteSentinel = 'NOTA_CONFIDENCIAL_LOG_98765';
    await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${tx.id}/my-share`,
      headers: alice.mutationHeaders,
      payload: { privateNotes: secretNoteSentinel },
    });

    // 5. PostgreSQL Core CHECK constraints on transaction_shares
    await expect(
      pool.query(
        `INSERT INTO transaction_shares (transaction_id, owner_user_id, invited_email_normalized, role, visibility_scope, invitation_status, share_amount_cents)
         VALUES ($1, $2, 'evil@example.com', 'editor', 'restricted', 'pending', 100)`,
        [tx.id, alice.user.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO transaction_shares (transaction_id, owner_user_id, invited_email_normalized, role, visibility_scope, invitation_status, share_amount_cents, currency_code)
         VALUES ($1, $2, 'usd@example.com', 'viewer', 'full', 'pending', 100, 'USD')`,
        [tx.id, alice.user.id],
      ),
    ).rejects.toThrow();

    const fullLogs = logChunks.join('');
    expect(fullLogs).not.toContain(secretNoteSentinel);
    expect(fullLogs).not.toContain(alice.cookie);
    expect(fullLogs).not.toContain(bob.cookie);

    await app.close();
  });
});
