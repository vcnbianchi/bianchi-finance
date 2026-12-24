import type {
  CreditCardDto,
  DashboardResponse,
  FinancialAccountDto,
  ShareInvitationDto,
  SharedAuditEntryDto,
  SharedBalancesResponse,
  SharedTransactionViewDto,
  TransactionDto,
  UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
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

describe('Permanent Account Deletion & Shared Anonymization (TASK-013 / CA-06 / SEC-10)', () => {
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
      'TRUNCATE TABLE expense_adjustments, audit_entries, settlements, transaction_shares, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    await pool.end();
  });

  it('requires auth, CSRF, and password; permanently removes private data & physical MinIO PDFs while anonymizing shared transactions for remaining participants (CA-06, SEC-10)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });

    const alice = await registerTestUser(app, 'Alice SecretName', 'alice-secret@example.com');
    const bob = await registerTestUser(app, 'Bob Survivor', 'bob@example.com');
    const carol = await registerTestUser(app, 'Carol DeletedGuest', 'carol-guest@example.com');
    const validPassword = 'SenhaSuperSegura123!';

    // Unauthenticated -> 401
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/auth/account/delete',
          payload: { password: validPassword },
        })
      ).statusCode,
    ).toBe(401);

    // Missing CSRF -> 403
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/auth/account/delete',
          headers: { cookie: alice.cookie, origin: TEST_ORIGIN },
          payload: { password: validPassword },
        })
      ).statusCode,
    ).toBe(403);

    // Wrong password -> 401
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/auth/account/delete',
          headers: alice.mutationHeaders,
          payload: { password: 'WrongPassword123!' },
        })
      ).statusCode,
    ).toBe(401);

    // Seed Alice with private account, card, private transaction, uploaded PDF in MinIO, shared expense with Bob, and a Settlement!
    const aliceAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Privada Alice', type: 'checking', initialBalanceCents: 200000 },
      })
    ).json().account as FinancialAccountDto;

    const aliceCard = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão Alice', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    const bobAcc = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: bob.mutationHeaders,
        payload: { name: 'Conta Bob', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    // Private transaction of Alice (must be deleted)
    await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Despesa Privada Alice',
        amountCents: 15000,
        occurredOn: '2026-06-05',
        creditCardId: aliceCard.id,
      },
    });

    // Private PDF upload of Alice (must be physically removed from MinIO)
    const multipart = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: 'comprovante-alice.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf('Comprovante privado Alice'),
      },
    });
    const docRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(docRes.statusCode).toBe(201);
    const aliceDocId = (docRes.json() as UploadImportedDocumentResponse).document.id;
    const keyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [aliceDocId],
    );
    const aliceStorageKey = keyRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(aliceStorageKey);

    // Verify PDF exists in MinIO before deletion
    expect(await fileStorage.objectExists(aliceStorageKey)).toBe(true);

    // Shared transaction owned by Alice with Bob (accepted) + Settlement
    const aliceSharedTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Jantar Compartilhado Alice e Bob',
          amountCents: 20000,
          occurredOn: '2026-06-10',
          financialAccountId: aliceAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${aliceSharedTx.id}/share`,
          headers: alice.mutationHeaders,
          payload: {
            splitRule: 'equal',
            ownerShareAmountCents: 10000,
            participants: [
              { email: 'bob@example.com', role: 'editor', visibilityScope: 'full', shareAmountCents: 10000 },
            ],
          },
        })
      ).statusCode,
    ).toBe(201);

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

    // Bob pays partial Settlement R$ 40,00 to Alice
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/settlements',
          headers: bob.mutationHeaders,
          payload: {
            direction: 'pay',
            counterpartyUserId: alice.user.id,
            amountCents: 4000,
            settledOn: '2026-06-11',
            financialAccountId: bobAcc.id,
            transactionId: aliceSharedTx.id,
          },
        })
      ).statusCode,
    ).toBe(201);

    // Shared transaction owned by Bob with Carol (accepted) — to test guest account deletion too!
    const bobSharedTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: bob.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Passeio Bob e Carol',
          amountCents: 10000,
          occurredOn: '2026-06-12',
          financialAccountId: bobAcc.id,
        },
      })
    ).json().transaction as TransactionDto;

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/transactions/${bobSharedTx.id}/share`,
          headers: bob.mutationHeaders,
          payload: {
            splitRule: 'equal',
            ownerShareAmountCents: 5000,
            participants: [
              { email: 'carol-guest@example.com', role: 'viewer', visibilityScope: 'full', shareAmountCents: 5000 },
            ],
          },
        })
      ).statusCode,
    ).toBe(201);

    const carolInv = (
      (await app.inject({ method: 'GET', url: '/share-invitations', headers: { cookie: carol.cookie } }))
        .json().invitations as ShareInvitationDto[]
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

    // --- 1. Alice (Owner of aliceSharedTx) permanently deletes her account ---
    const deleteAliceRes = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: alice.mutationHeaders,
      payload: { password: validPassword },
    });
    expect(deleteAliceRes.statusCode).toBe(204);

    // Alice's session is invalidated and login fails
    expect(
      (await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie: alice.cookie } }))
        .statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/auth/login',
          payload: { email: 'alice-secret@example.com', password: validPassword },
        })
      ).statusCode,
    ).toBe(401);

    // Verify ZERO private DB rows remain for Alice
    expect((await pool.query('SELECT id FROM users WHERE id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM sessions WHERE user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM financial_accounts WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM credit_cards WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM statements WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM categories WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM imported_documents WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);
    expect((await pool.query('SELECT id FROM transactions WHERE owner_user_id = $1', [alice.user.id])).rows).toHaveLength(0);

    // Verify Alice's PDF binary was PHYSICALLY DELETED from real MinIO (SEC-10)!
    expect(await fileStorage.objectExists(aliceStorageKey)).toBe(false);
    uploadedKeysToCleanup.delete(aliceStorageKey);

    // Verify Bob STILL sees aliceSharedTx intact, anonymized as "Usuário removido" with ZERO old name or email!
    const bobSharedRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceSharedTx.id}`,
      headers: { cookie: bob.cookie },
    });
    expect(bobSharedRes.statusCode).toBe(200);
    const bobSharedView = bobSharedRes.json().transaction as SharedTransactionViewDto;
    expect(bobSharedView.sharedBy.id).toBeNull();
    expect(bobSharedView.sharedBy.name).toBe('Usuário removido');
    expect(bobSharedView.myShare.shareAmountCents).toBe(10000);
    expect(bobSharedRes.body).not.toContain('Alice SecretName');
    expect(bobSharedRes.body).not.toContain('alice-secret@example.com');
    expect(bobSharedRes.body).not.toContain('@anonymized.local');

    // Audit history for aliceSharedTx is preserved and anonymized!
    const bobAuditRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${aliceSharedTx.id}/audit`,
      headers: { cookie: bob.cookie },
    });
    expect(bobAuditRes.statusCode).toBe(200);
    const bobAudit = bobAuditRes.json().entries as SharedAuditEntryDto[];
    expect(bobAudit.length).toBeGreaterThan(0);
    expect(bobAudit.some((e) => e.actorDisplayName === 'Usuário removido')).toBe(true);
    expect(bobAuditRes.body).not.toContain('Alice SecretName');
    expect(bobAuditRes.body).not.toContain('alice-secret@example.com');

    // Surviving Settlement shows counterparty as "Usuário removido"
    const bobBalances = (
      await app.inject({ method: 'GET', url: '/shared-balances', headers: { cookie: bob.cookie } })
    ).json() as SharedBalancesResponse;
    expect(bobBalances.settlements).toHaveLength(1);
    expect(bobBalances.settlements[0]?.counterpartyName).toBe('Usuário removido');

    // Bob's Dashboard STILL counts Bob's R$ 100,00 share from aliceSharedTx + R$ 50,00 from bobSharedTx = R$ 150,00!
    const bobDash = (
      await app.inject({ method: 'GET', url: '/dashboard?year=2026&month=6', headers: { cookie: bob.cookie } })
    ).json() as DashboardResponse;
    expect(bobDash.monthlySummary.totalExpenseCents).toBe(15000);

    // --- 2. Carol (Guest on bobSharedTx) permanently deletes her account ---
    const deleteCarolRes = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: carol.mutationHeaders,
      payload: { password: validPassword },
    });
    expect(deleteCarolRes.statusCode).toBe(204);

    // Bob's bobSharedTx remains intact with Carol anonymized as "Usuário removido" (ZERO name/email leak)!
    const bobOwnSharedRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${bobSharedTx.id}`,
      headers: { cookie: bob.cookie },
    });
    expect(bobOwnSharedRes.statusCode).toBe(200);
    expect(bobOwnSharedRes.body).toContain('Usuário removido');
    expect(bobOwnSharedRes.body).not.toContain('Carol DeletedGuest');
    expect(bobOwnSharedRes.body).not.toContain('carol-guest@example.com');
    expect(bobOwnSharedRes.body).not.toContain('@anonymized.local');

    const bobOwnAuditRes = await app.inject({
      method: 'GET',
      url: `/shared-transactions/${bobSharedTx.id}/audit`,
      headers: { cookie: bob.cookie },
    });
    expect(bobOwnAuditRes.statusCode).toBe(200);
    expect(bobOwnAuditRes.body).not.toContain('Carol DeletedGuest');
    expect(bobOwnAuditRes.body).not.toContain('carol-guest@example.com');

    // --- 3. Editor (Bob) can still edit the split on aliceSharedTx after Owner (Alice) deleted her account (no 500 CHECK crash!) ---
    const aliceOwnerShareId =
      bobSharedView.visibilityScope === 'full'
        ? bobSharedView.participants.find((p) => p.role === 'owner')!.shareId
        : '';
    const bobEditorShareId = bobSharedView.myShare.id;

    const editAfterOwnerDeleted = await app.inject({
      method: 'PATCH',
      url: `/shared-transactions/${aliceSharedTx.id}`,
      headers: bob.mutationHeaders,
      payload: {
        description: 'Jantar Ajustado Pós-Anonimização',
        splitRule: 'fixed_amount',
        shares: [
          { shareId: aliceOwnerShareId, shareAmountCents: 12000 },
          { shareId: bobEditorShareId, shareAmountCents: 8000 },
        ],
      },
    });
    expect(editAfterOwnerDeleted.statusCode).toBe(200);
    expect(editAfterOwnerDeleted.body).not.toContain('@anonymized.local');

    // --- 4. Re-registering with the deleted user's old email succeeds cleanly (201) ---
    const reRegistered = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Nova Alice',
        email: 'alice-secret@example.com',
        password: validPassword,
      },
    });
    expect(reRegistered.statusCode).toBe(201);

    // --- 5. When the LAST surviving participant (Bob) also deletes their account, orphaned ownerless shared tx is purged ---
    const deleteBobRes = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: bob.mutationHeaders,
      payload: { password: validPassword },
    });
    expect(deleteBobRes.statusCode).toBe(204);
    expect(
      (await pool.query('SELECT id FROM transactions WHERE id = $1', [aliceSharedTx.id])).rows,
    ).toHaveLength(0);
    expect(
      (await pool.query('SELECT id FROM settlements WHERE transaction_id = $1', [aliceSharedTx.id]))
        .rows,
    ).toHaveLength(0);

    await app.close();
  });
});
