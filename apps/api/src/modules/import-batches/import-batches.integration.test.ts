import type {
  ConfirmImportBatchResponse,
  CreditCardDto,
  FinancialAccountDto,
  ImportBatchDetailDto,
  TransactionListResponse,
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
  createSyntheticTextPdf,
  registerTestUser,
} from '../../test/testHelpers.js';
import { createS3FileStorageFromEnv } from '../imported-documents/index.js';
import { CleanupAbandonedImportBatchesUseCase, type DocumentExtractorPort } from './index.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ?? 'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

async function waitForBatchSettled(
  app: Awaited<ReturnType<typeof buildApp>>,
  cookie: string,
  batchId: string,
  timeoutMs = 15_000,
): Promise<ImportBatchDetailDto> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await app.inject({
      method: 'GET',
      url: `/import-batches/${batchId}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const detail = res.json() as ImportBatchDetailDto;
    if (detail.batch.status !== 'processing') {
      return detail;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for import batch ${batchId} to finish processing.`);
}

const env = loadEnv();
const TEST_S3_BUCKET = 'bianchi-finance-documents-test';

describe('ImportedDocuments & ImportBatches — NestJS + PostgreSQL + MinIO Integration (CA-03, SEC-05..SEC-08, DP-03)', () => {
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
      'TRUNCATE TABLE expense_adjustments, audit, import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, cards, accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    await pool.end();
  });

  it('uploads private PDF to MinIO, flags SHA-256 duplicates, enforces anti-IDOR 404 download, and purges PDFs on account deletion', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    // Reject path traversal filename
    const badFile = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: '../secret.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf('Bad'),
      },
    });
    const badRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': badFile.contentType },
      payload: badFile.body,
    });
    expect(badRes.statusCode).toBe(400);

    // Upload valid PDF
    const pdfBuffer = createMinimalValidPdf('Comprovante Privado Alice');
    const multipart = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: 'comprovante.pdf',
        contentType: 'application/pdf',
        content: pdfBuffer,
      },
    });
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const uploaded = uploadRes.json() as UploadImportedDocumentResponse;
    expect(uploaded.isDuplicateUpload).toBe(false);

    const keyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [uploaded.document.id],
    );
    const storageKey = keyRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(storageKey);
    expect(await fileStorage.objectExists(storageKey)).toBe(true);

    // Bob receives 404 on download (SEC-03)
    const bobDownload = await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: bob.cookie },
    });
    expect(bobDownload.statusCode).toBe(404);

    // Alice downloads with strict security headers
    const aliceDownload = await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: alice.cookie },
    });
    expect(aliceDownload.statusCode).toBe(200);
    expect(aliceDownload.headers['content-disposition']).toContain('attachment;');
    expect(aliceDownload.headers['x-content-type-options']).toBe('nosniff');
    expect(aliceDownload.headers['cache-control']).toBe('private, no-store');

    // Re-uploading same PDF warns isDuplicateUpload = true
    const dupUploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(dupUploadRes.statusCode).toBe(201);
    const dupUploaded = dupUploadRes.json() as UploadImportedDocumentResponse;
    expect(dupUploaded.isDuplicateUpload).toBe(true);
    expect(dupUploaded.duplicateOfDocumentId).toBe(uploaded.document.id);

    const dupKeyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [dupUploaded.document.id],
    );
    const dupStorageKey = dupKeyRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(dupStorageKey);

    // Account deletion physically removes ALL MinIO PDFs via AccountDeletionRequestedEvent (SEC-10)
    const delAcc = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: alice.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(delAcc.statusCode).toBe(204);
    expect(await fileStorage.objectExists(storageKey)).toBe(false);
    expect(await fileStorage.objectExists(dupStorageKey)).toBe(false);

    await app.close();
  });

  it('runs full async pg-boss Import Batch workflow: 202 queued -> worker extract -> duplicate detection -> edit/link/ignore -> idempotent confirm -> PDF delete preserves transactions', async () => {
    const app = await buildApp({
      pool,
      databaseUrl: TEST_DATABASE_URL,
      usePgBoss: true,
      pdfExtractionPollIntervalSeconds: 0.5,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const acc = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Principal', type: 'checking', initialBalanceCents: 100000 },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/cards',
        headers: alice.mutationHeaders,
        payload: { name: 'Cartão Itaú', brand: 'visa', closingDay: 10, dueDay: 20 },
      })
    ).json().creditCard as CreditCardDto;

    // Seed existing transaction to trigger Layer 2 duplicate detection
    const existingTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Supermercado Extra',
          amountCents: 15000,
          occurredOn: '2026-06-05',
          creditCardId: card.id,
        },
      })
    ).json().transaction as { id: string };

    const pdf = createSyntheticTextPdf([
      [
        'Fatura Cartao Itau 2026',
        '05/06/2026 Supermercado Extra 150,00',
        '06/06/2026 Padaria Central 35,50',
        '07/06/2026 Compra Ignorar 20,00',
        '08/06/2026 Credito Cashback +50,00',
      ],
    ]);
    const multipart = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'fatura-itau.pdf',
        contentType: 'application/pdf',
        content: pdf,
      },
    });
    const docRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(docRes.statusCode).toBe(201);
    const docId = (docRes.json() as UploadImportedDocumentResponse).document.id;

    const keyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [docId],
    );
    const storageKey = keyRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(storageKey);

    const batchRes = await app.inject({
      method: 'POST',
      url: `/imported-documents/${docId}/import-batch`,
      headers: alice.mutationHeaders,
      payload: { defaultCreditCardId: card.id },
    });
    expect(batchRes.statusCode).toBe(202);
    const queued = batchRes.json() as ImportBatchDetailDto;
    expect(queued.batch.status).toBe('processing');
    expect(queued.items).toHaveLength(0);

    const detail = await waitForBatchSettled(app, alice.cookie, queued.batch.id);
    expect(detail.batch.status).toBe('ready_for_review');
    expect(detail.items).toHaveLength(4);

    // Verify list endpoint resolves document headers without cross-table SQL joins
    const listBatchesRes = await app.inject({
      method: 'GET',
      url: '/import-batches',
      headers: { cookie: alice.cookie },
    });
    expect(listBatchesRes.statusCode).toBe(200);
    expect(listBatchesRes.json().batches).toHaveLength(1);
    expect(listBatchesRes.json().batches[0].documentFilename).toBe('fatura-itau.pdf');

    const [item1, item2, item3, item4] = detail.items;
    expect(item1!.possibleDuplicate).toBe(true);
    expect(item1!.candidateTransactionId).toBe(existingTx.id);
    expect(item4!.type).toBe('income');
    expect(item4!.creditCardId).toBeNull();

    // Link item1 to existingTx, ignore item3, assign bank account to income item4
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${detail.batch.id}/items/${item1!.id}`,
          headers: alice.mutationHeaders,
          payload: { action: 'link' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${detail.batch.id}/items/${item3!.id}`,
          headers: alice.mutationHeaders,
          payload: { action: 'ignore' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${detail.batch.id}/items/${item4!.id}`,
          headers: alice.mutationHeaders,
          payload: { financialAccountId: acc.id },
        })
      ).statusCode,
    ).toBe(200);

    // Confirm with idempotency key
    const confirm1 = await app.inject({
      method: 'POST',
      url: `/import-batches/${detail.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-key-2026-06-01' },
    });
    expect(confirm1.statusCode).toBe(200);
    const conf1Body = confirm1.json() as ConfirmImportBatchResponse;
    expect(conf1Body.importedCount).toBe(2);
    expect(conf1Body.linkedCount).toBe(1);
    expect(conf1Body.ignoredCount).toBe(1);
    expect(conf1Body.alreadyConfirmed).toBe(false);

    // Repeat confirmation with same idempotency key -> idempotent, zero duplicate writes
    const confirm2 = await app.inject({
      method: 'POST',
      url: `/import-batches/${detail.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-key-2026-06-01' },
    });
    expect(confirm2.statusCode).toBe(200);
    expect((confirm2.json() as ConfirmImportBatchResponse).alreadyConfirmed).toBe(true);

    // Deleting PDF removes MinIO binary while preserving all 3 confirmed/linked transactions (SEC-06)
    const delDoc = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${docId}`,
      headers: alice.mutationHeaders,
    });
    expect(delDoc.statusCode).toBe(204);
    expect(await fileStorage.objectExists(storageKey)).toBe(false);

    const txList = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(txList.transactions).toHaveLength(3);
    expect(txList.transactions.some((t) => t.description === item2!.description)).toBe(true);

    await app.close();
  });

  it('cancels open import batch via ImportedDocumentDeletedEvent when PDF is deleted before confirmation', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const pdf = createSyntheticTextPdf([['05/06/2026 Cafeteria 25,00']]);
    const multipart = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'open-batch.pdf',
        contentType: 'application/pdf',
        content: pdf,
      },
    });
    const docId = (
      (
        await app.inject({
          method: 'POST',
          url: '/imported-documents',
          headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
          payload: multipart.body,
        })
      ).json() as UploadImportedDocumentResponse
    ).document.id;

    const batchId = (
      (
        await app.inject({
          method: 'POST',
          url: `/imported-documents/${docId}/import-batch`,
          headers: alice.mutationHeaders,
          payload: {},
        })
      ).json() as ImportBatchDetailDto
    ).batch.id;

    const delDoc = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${docId}`,
      headers: alice.mutationHeaders,
    });
    expect(delDoc.statusCode).toBe(204);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/import-batches/${batchId}`,
      headers: { cookie: alice.cookie },
    });
    expect(detailRes.statusCode).toBe(200);
    expect((detailRes.json() as ImportBatchDetailDto).batch.status).toBe('cancelled');

    await app.close();
  });

  it('handles failing DocumentExtractorPort safely (SEC-08) and enforces DP-03 cancel & 7-day abandoned cleanup', async () => {
    const failingExtractor: DocumentExtractorPort = {
      extract: async () => {
        throw new Error('Unexpected parser crash');
      },
    };
    const app = await buildApp({
      pool,
      fileStorage,
      documentExtractor: failingExtractor,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const multipart = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'broken.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf('Broken'),
      },
    });
    const docId = (
      (
        await app.inject({
          method: 'POST',
          url: '/imported-documents',
          headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
          payload: multipart.body,
        })
      ).json() as UploadImportedDocumentResponse
    ).document.id;

    const keyRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [docId],
    );
    const storageKey = keyRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(storageKey);

    const batchRes = await app.inject({
      method: 'POST',
      url: `/imported-documents/${docId}/import-batch`,
      headers: alice.mutationHeaders,
      payload: {},
    });
    expect(batchRes.statusCode).toBe(202);
    const queued = batchRes.json() as ImportBatchDetailDto;
    expect(queued.batch.status).toBe('processing');

    const detail = await waitForBatchSettled(app, alice.cookie, queued.batch.id);
    expect(detail.batch.status).toBe('failed');
    expect(detail.items).toHaveLength(0);

    // Backdate created_at by 10 days and run DP-03 abandoned cleanup
    await pool.query(`UPDATE import_batches SET created_at = NOW() - INTERVAL '10 days' WHERE id = $1`, [
      detail.batch.id,
    ]);
    const cleanupUseCase = app.get(CleanupAbandonedImportBatchesUseCase);
    const cleanupResult = await cleanupUseCase.execute();
    expect(cleanupResult.cleanedBatchesCount).toBe(1);
    expect(cleanupResult.deletedObjectsCount).toBe(1);
    expect(await fileStorage.objectExists(storageKey)).toBe(false);

    await app.close();
  });

  it('prevents duplicates when re-importing an overlapping Itaú period via stable natural keys (even after renaming imported transactions)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice Itau', 'alice-itau@example.com');

    const itauAccount = (
      await app.inject({
        method: 'POST',
        url: '/accounts',
        headers: alice.mutationHeaders,
        payload: { name: 'Conta Itaú', type: 'checking', bankCode: 'itau', initialBalanceCents: 500000 },
      })
    ).json().account as FinancialAccountDto;

    const uploadPdf = async (filename: string, lines: string[]) => {
      const pdf = createSyntheticTextPdf([lines]);
      const multipart = buildMultipartPayload({
        fields: { documentType: 'bank_extract' },
        file: { filename, contentType: 'application/pdf', content: pdf },
      });
      const res = await app.inject({
        method: 'POST',
        url: '/imported-documents',
        headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
        payload: multipart.body,
      });
      expect(res.statusCode).toBe(201);
      const docId = (res.json() as UploadImportedDocumentResponse).document.id;
      const keyRow = await pool.query<{ storage_key: string }>(
        'SELECT storage_key FROM imported_documents WHERE id = $1',
        [docId],
      );
      uploadedKeysToCleanup.add(keyRow.rows[0]!.storage_key);
      return docId;
    };

    // Period 1: June 1..15 (includes two legitimate identical Uber rides on the same day)
    const doc1Id = await uploadPdf('extrato-itau-jun-p1.pdf', [
      'Itau Unibanco Extrato 2026',
      '05/06/2026 UBER TRIP -R$ 25,00',
      '05/06/2026 UBER TRIP -R$ 25,00',
      '10/06/2026 SUPERMERCADO EXTRA -R$ 150,00',
    ]);

    const batch1Res = await app.inject({
      method: 'POST',
      url: `/imported-documents/${doc1Id}/import-batch`,
      headers: alice.mutationHeaders,
      payload: { defaultFinancialAccountId: itauAccount.id },
    });
    expect(batch1Res.statusCode).toBe(202);
    const batch1Queued = batch1Res.json() as ImportBatchDetailDto;
    const batch1 = await waitForBatchSettled(app, alice.cookie, batch1Queued.batch.id);
    expect(batch1.batch.status).toBe('ready_for_review');
    expect(batch1.items).toHaveLength(3);
    expect(batch1.items.every((item) => item.action === 'import')).toBe(true);

    const confirm1 = await app.inject({
      method: 'POST',
      url: `/import-batches/${batch1.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-itau-p1-0001' },
    });
    expect(confirm1.statusCode).toBe(200);
    expect((confirm1.json() as ConfirmImportBatchResponse).importedCount).toBe(3);

    // Rename one imported transaction in the ledger to verify natural key survives user edits
    const txsAfterFirst = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(txsAfterFirst.transactions).toHaveLength(3);
    const marketTx = txsAfterFirst.transactions.find((t) => t.amountCents === 15000)!;
    const renameRes = await app.inject({
      method: 'PATCH',
      url: `/transactions/${marketTx.id}`,
      headers: alice.mutationHeaders,
      payload: { description: 'Compras do Mes' },
    });
    expect(renameRes.statusCode).toBe(200);

    // Period 2: Full June 1..30 (different SHA-256!) overlapping the 3 previous items + 1 new item
    const doc2Id = await uploadPdf('extrato-itau-jun-full.pdf', [
      'Itau Unibanco Extrato Mensal 2026',
      '05/06/2026 UBER TRIP -R$ 25,00',
      '05/06/2026 UBER TRIP -R$ 25,00',
      '10/06/2026 SUPERMERCADO EXTRA -R$ 150,00',
      '20/06/2026 FARMACIA DROGASIL -R$ 80,00',
    ]);

    const batch2Res = await app.inject({
      method: 'POST',
      url: `/imported-documents/${doc2Id}/import-batch`,
      headers: alice.mutationHeaders,
      payload: { defaultFinancialAccountId: itauAccount.id },
    });
    expect(batch2Res.statusCode).toBe(202);
    const batch2Queued = batch2Res.json() as ImportBatchDetailDto;
    const batch2 = await waitForBatchSettled(app, alice.cookie, batch2Queued.batch.id);
    expect(batch2.batch.status).toBe('ready_for_review');
    expect(batch2.items).toHaveLength(4);

    // First 3 already-imported items default to 'ignore' with candidateTransactionId; only item 4 defaults to 'import'
    expect(batch2.items[0]!.possibleDuplicate).toBe(true);
    expect(batch2.items[0]!.action).toBe('ignore');
    expect(batch2.items[1]!.possibleDuplicate).toBe(true);
    expect(batch2.items[1]!.action).toBe('ignore');
    expect(batch2.items[2]!.possibleDuplicate).toBe(true);
    expect(batch2.items[2]!.candidateTransactionId).toBe(marketTx.id);
    expect(batch2.items[2]!.action).toBe('ignore');
    expect(batch2.items[3]!.possibleDuplicate).toBe(false);
    expect(batch2.items[3]!.action).toBe('import');

    const confirm2 = await app.inject({
      method: 'POST',
      url: `/import-batches/${batch2.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-itau-p2-0001' },
    });
    expect(confirm2.statusCode).toBe(200);
    const conf2Body = confirm2.json() as ConfirmImportBatchResponse;
    expect(conf2Body.importedCount).toBe(1);
    expect(conf2Body.ignoredCount).toBe(3);

    const txsAfterSecond = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json() as TransactionListResponse;
    expect(txsAfterSecond.transactions).toHaveLength(4);

    // Defense in depth: forcing action='import' on an already-imported natural key is rejected with 409
    const doc3Id = await uploadPdf('extrato-itau-jun-forced.pdf', [
      'Itau Unibanco Reenvio 2026',
      '20/06/2026 FARMACIA DROGASIL -R$ 80,00',
    ]);
    const batch3Res = await app.inject({
      method: 'POST',
      url: `/imported-documents/${doc3Id}/import-batch`,
      headers: alice.mutationHeaders,
      payload: { defaultFinancialAccountId: itauAccount.id },
    });
    expect(batch3Res.statusCode).toBe(202);
    const batch3Queued = batch3Res.json() as ImportBatchDetailDto;
    const batch3 = await waitForBatchSettled(app, alice.cookie, batch3Queued.batch.id);
    expect(batch3.items[0]!.action).toBe('ignore');

    await app.inject({
      method: 'PATCH',
      url: `/import-batches/${batch3.batch.id}/items/${batch3.items[0]!.id}`,
      headers: alice.mutationHeaders,
      payload: { action: 'import' },
    });

    const forcedConfirm = await app.inject({
      method: 'POST',
      url: `/import-batches/${batch3.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-itau-p3-0001' },
    });
    expect(forcedConfirm.statusCode).toBe(409);
    expect(forcedConfirm.json().code).toBe('IMPORT_ITEM_ALREADY_IMPORTED');

    await app.close();
  });
});
