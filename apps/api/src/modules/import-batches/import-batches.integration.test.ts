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
import {
  CleanupAbandonedImportBatchesUseCase,
  type DocumentExtractorPort,
} from './index.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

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

  it('runs full Import Batch workflow: extract -> duplicate detection -> edit/link/ignore -> idempotent confirm -> PDF delete preserves transactions', async () => {
    const app = await buildApp({
      pool,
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
    expect(batchRes.statusCode).toBe(201);
    const detail = batchRes.json() as ImportBatchDetailDto;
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
    expect(batchRes.statusCode).toBe(201);
    const detail = batchRes.json() as ImportBatchDetailDto;
    expect(detail.batch.status).toBe('failed');
    expect(detail.items).toHaveLength(0);

    // Backdate created_at by 10 days and run DP-03 abandoned cleanup
    await pool.query(
      `UPDATE import_batches SET created_at = NOW() - INTERVAL '10 days' WHERE id = $1`,
      [detail.batch.id],
    );
    const cleanupUseCase = app.get(CleanupAbandonedImportBatchesUseCase);
    const cleanupResult = await cleanupUseCase.execute();
    expect(cleanupResult.cleanedBatchesCount).toBe(1);
    expect(cleanupResult.deletedObjectsCount).toBe(1);
    expect(await fileStorage.objectExists(storageKey)).toBe(false);

    await app.close();
  });
});
