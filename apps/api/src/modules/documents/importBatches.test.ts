import type {
  CategoryDto,
  ConfirmImportBatchResponse,
  CreditCardDto,
  DashboardResponse,
  FinancialAccountDto,
  ImportBatchDetailDto,
  TransactionDto,
  UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { loadEnv } from '../../config/env.js';
import { createDatabaseClient } from '../../db/client.js';
import {
  TEST_ORIGIN,
  buildMultipartPayload,
  createSyntheticTextPdf,
  registerTestUser,
} from '../../test/testHelpers.js';
import {
  DocumentExtractionError,
  type DocumentExtractorPort,
} from './documentExtractorPort.js';
import { cleanupAbandonedImportBatches } from './importBatchService.js';
import { createS3FileStorageFromEnv } from './s3FileStorage.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const env = loadEnv();
const TEST_S3_BUCKET = 'bianchi-finance-documents-test';

function buildMultipartPdf(filename: string, documentType: string, content: Buffer) {
  return buildMultipartPayload({
    fields: { documentType },
    file: {
      filename,
      contentType: 'application/pdf',
      content,
    },
  });
}

describe('Import Batch — Extraction, Review, Duplicates, Idempotency & DP-03 (TASK-008)', () => {
  const dbClient = createDatabaseClient(TEST_DATABASE_URL);
  const { pool, db } = dbClient;
  const fileStorage = createS3FileStorageFromEnv(env, { bucket: TEST_S3_BUCKET });
  const uploadedKeysToCleanup = new Set<string>();

  async function trackUploadedDocumentKey(documentId: string): Promise<string> {
    const res = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [documentId],
    );
    const key = res.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(key);
    return key;
  }

  beforeAll(async () => {
    await fileStorage.ensureBucket();
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE import_batch_items, import_batches, imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    await pool.end();
  });

  it('runs full upload -> extract -> review/edit (including destination switch & duplicate recalculation) -> import/ignore/link confirm -> PDF deletion preserving linked & imported transactions (CA-03, SEC-06)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const account = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Corrente',
          type: 'checking',
          bankCode: 'nubank',
          initialBalanceCents: 100000,
        },
      })
    ).json().account as FinancialAccountDto;

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Cartão Principal',
          brand: 'mastercard',
          closingDay: 20,
          dueDay: 28,
        },
      })
    ).json().creditCard as CreditCardDto;

    const categoriesRes = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: { cookie: alice.cookie },
    });
    const foodCategory = (categoriesRes.json().categories as CategoryDto[])[0]!;

    const existingTx = (
      await app.inject({
        method: 'POST',
        url: '/transactions',
        headers: alice.mutationHeaders,
        payload: {
          type: 'expense',
          description: 'Supermercado Central',
          amountCents: 15000,
          occurredOn: '2026-03-10',
          financialAccountId: account.id,
        },
      })
    ).json().transaction as TransactionDto;

    // Upload synthetic statement PDF with:
    // 1. Duplicate match by description/date/amount
    // 2. Expense item to edit & switch from defaultCreditCardId -> financialAccountId (tests destination override)
    // 3. Expense item to keep on card
    // 4. Credit/income line in statement (must NOT inherit defaultCreditCardId, and must allow PATCH ignore)
    const syntheticPdf = createSyntheticTextPdf([
      [
        'FATURA MARCO 2026',
        '11/03/2026 Supermercado Central Ltda R$ 150,00',
        '12/03/2026 Farmacia Saude R$ 85,40',
        '13/03/2026 Livraria Centro R$ 60,00',
        '14/03/2026 Credito Bonificacao +25,00',
      ],
    ]);
    const multipart = buildMultipartPdf('fatura-marco.pdf', 'statement', syntheticPdf);
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const docId = (uploadRes.json() as UploadImportedDocumentResponse).document.id;
    const storageKey = await trackUploadedDocumentKey(docId);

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

    const [item1, item2, _item3, item4] = detail.items;
    expect(item1!.possibleDuplicate).toBe(true);
    expect(item1!.candidateTransactionId).toBe(existingTx.id);
    expect(item2!.possibleDuplicate).toBe(false);
    // Income item in statement MUST NOT inherit defaultCreditCardId!
    expect(item4!.type).toBe('income');
    expect(item4!.creditCardId).toBeNull();

    // Before confirmation, Dashboard and balances remain completely unchanged (CA-03).
    const dashBefore = (
      await app.inject({
        method: 'GET',
        url: '/dashboard?year=2026&month=3',
        headers: { cookie: alice.cookie },
      })
    ).json() as DashboardResponse;
    expect(dashBefore.consolidatedBalanceCents).toBe(85000);
    expect(dashBefore.monthlySummary.totalExpenseCents).toBe(15000);
    expect(dashBefore.statements).toHaveLength(0);

    // Editing item2 to match existingTx amount/date/account dynamically recalculates possibleDuplicate!
    const recalcPatch = await app.inject({
      method: 'PATCH',
      url: `/import-batches/${detail.batch.id}/items/${item2!.id}`,
      headers: alice.mutationHeaders,
      payload: {
        amountCents: 15000,
        occurredOn: '2026-03-11',
        financialAccountId: account.id,
      },
    });
    expect(recalcPatch.statusCode).toBe(200);
    expect(recalcPatch.json().item.possibleDuplicate).toBe(true);
    expect(recalcPatch.json().item.candidateTransactionId).toBe(existingTx.id);

    // Restore item2 as an account expense (overriding batch defaultCreditCardId) -> possibleDuplicate clears.
    const patch2 = await app.inject({
      method: 'PATCH',
      url: `/import-batches/${detail.batch.id}/items/${item2!.id}`,
      headers: alice.mutationHeaders,
      payload: {
        description: 'Farmacia Saude Revisada',
        amountCents: 9000,
        occurredOn: '2026-03-12',
        categoryId: foodCategory.id,
        financialAccountId: account.id,
        action: 'import',
      },
    });
    expect(patch2.statusCode).toBe(200);
    expect(patch2.json().item.possibleDuplicate).toBe(false);
    expect(patch2.json().item.financialAccountId).toBe(account.id);
    expect(patch2.json().item.creditCardId).toBeNull();

    // Link item1, keep item3 on card, ignore income item4.
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${detail.batch.id}/items/${item1!.id}`,
          headers: alice.mutationHeaders,
          payload: { action: 'link', linkedTransactionId: existingTx.id },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${detail.batch.id}/items/${item4!.id}`,
          headers: alice.mutationHeaders,
          payload: { action: 'ignore' },
        })
      ).statusCode,
    ).toBe(200);

    // Confirm batch: must succeed even though item2 overrode defaultCreditCardId with financialAccountId!
    const confirmRes = await app.inject({
      method: 'POST',
      url: `/import-batches/${detail.batch.id}/confirm`,
      headers: alice.mutationHeaders,
      payload: { idempotencyKey: 'confirm-key-unique-001' },
    });
    expect(confirmRes.statusCode).toBe(200);
    const confirmBody = confirmRes.json() as ConfirmImportBatchResponse;
    expect(confirmBody.batch.status).toBe('confirmed');
    expect(confirmBody.importedCount).toBe(2);
    expect(confirmBody.linkedCount).toBe(1);
    expect(confirmBody.ignoredCount).toBe(1);
    expect(confirmBody.alreadyConfirmed).toBe(false);

    // Verify ledger state: existingTx linked (15000), item2 on account (9000), item3 on card (6000), item4 ignored.
    const txListRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    const allTxs = txListRes.json().transactions as TransactionDto[];
    expect(allTxs).toHaveLength(3);

    const linkedTx = allTxs.find((t) => t.id === existingTx.id)!;
    expect(linkedTx.importedDocumentId).toBe(docId);

    const accountImportedTx = allTxs.find((t) => t.description === 'Farmacia Saude Revisada')!;
    expect(accountImportedTx.financialAccountId).toBe(account.id);
    expect(accountImportedTx.creditCardId).toBeNull();
    expect(accountImportedTx.importedDocumentId).toBe(docId);

    const cardImportedTx = allTxs.find((t) => t.description === 'Livraria Centro')!;
    expect(cardImportedTx.creditCardId).toBe(card.id);
    expect(cardImportedTx.financialAccountId).toBeNull();
    expect(cardImportedTx.importedDocumentId).toBe(docId);

    // Dashboard reflects: account balance = 100000 - 15000 - 9000 = 76000; card statement = 6000; total expenses = 30000.
    const dashAfter = (
      await app.inject({
        method: 'GET',
        url: '/dashboard?year=2026&month=3',
        headers: { cookie: alice.cookie },
      })
    ).json() as DashboardResponse;
    expect(dashAfter.consolidatedBalanceCents).toBe(76000);
    expect(dashAfter.monthlySummary.totalExpenseCents).toBe(30000);
    expect(dashAfter.statements).toHaveLength(1);
    expect(dashAfter.statements[0]!.totalExpensesCents).toBe(6000);

    // Delete PDF manually: physical file removed from MinIO while ALL 3 transactions survive intact (SEC-06).
    const deleteDocRes = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${docId}`,
      headers: alice.mutationHeaders,
    });
    expect(deleteDocRes.statusCode).toBe(204);
    expect(await fileStorage.objectExists(storageKey)).toBe(false);

    const txAfterDelete = (
      await app.inject({
        method: 'GET',
        url: '/transactions',
        headers: { cookie: alice.cookie },
      })
    ).json().transactions as TransactionDto[];
    expect(txAfterDelete).toHaveLength(3);

    await app.close();
  });

  it('flags SHA-256 duplicate PDFs, guarantees zero duplicate writes on concurrent confirmations, and prevents confirm/cancel races (SEC-07, DP-03, Scenario 6)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const account = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Principal',
          type: 'checking',
          bankCode: 'itau',
          initialBalanceCents: 50000,
        },
      })
    ).json().account as FinancialAccountDto;

    const syntheticPdf = createSyntheticTextPdf([['15/03/2026 Livraria Cultura -120,00']]);
    const multipart = buildMultipartPdf('extrato.pdf', 'bank_extract', syntheticPdf);

    const upload1 = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const doc1Id = (upload1.json() as UploadImportedDocumentResponse).document.id;
    const storageKey1 = await trackUploadedDocumentKey(doc1Id);

    // Concurrent batch creation on the same document: one succeeds (201), one gets 409.
    const [batchCreateA, batchCreateB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/imported-documents/${doc1Id}/import-batch`,
        headers: alice.mutationHeaders,
        payload: { defaultFinancialAccountId: account.id },
      }),
      app.inject({
        method: 'POST',
        url: `/imported-documents/${doc1Id}/import-batch`,
        headers: alice.mutationHeaders,
        payload: { defaultFinancialAccountId: account.id },
      }),
    ]);
    expect([batchCreateA.statusCode, batchCreateB.statusCode].sort()).toEqual([201, 409]);
    const batch1 = (
      batchCreateA.statusCode === 201 ? batchCreateA.json() : batchCreateB.json()
    ) as ImportBatchDetailDto;

    // Concurrent double confirmation with identical idempotencyKey.
    const sharedKey = 'concurrent-idempotency-key-001';
    const [confirmA, confirmB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/import-batches/${batch1.batch.id}/confirm`,
        headers: alice.mutationHeaders,
        payload: { idempotencyKey: sharedKey },
      }),
      app.inject({
        method: 'POST',
        url: `/import-batches/${batch1.batch.id}/confirm`,
        headers: alice.mutationHeaders,
        payload: { idempotencyKey: sharedKey },
      }),
    ]);

    expect(confirmA.statusCode).toBe(200);
    expect(confirmB.statusCode).toBe(200);
    const bodyA = confirmA.json() as ConfirmImportBatchResponse;
    const bodyB = confirmB.json() as ConfirmImportBatchResponse;
    expect([bodyA.alreadyConfirmed, bodyB.alreadyConfirmed].sort()).toEqual([false, true]);

    const txRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    expect(txRes.json().transactions).toHaveLength(1);

    // Re-confirming with different key -> 409; cancelling confirmed batch -> 409 and keeps PDF intact.
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/import-batches/${batch1.batch.id}/confirm`,
          headers: alice.mutationHeaders,
          payload: { idempotencyKey: 'different-key-002' },
        })
      ).statusCode,
    ).toBe(409);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/import-batches/${batch1.batch.id}/cancel`,
          headers: alice.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(409);
    expect(await fileStorage.objectExists(storageKey1)).toBe(true);

    // Re-uploading exact same PDF flags isDuplicateDocument and tests confirm vs cancel race atomicity.
    const upload2 = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const doc2Id = (upload2.json() as UploadImportedDocumentResponse).document.id;
    const storageKey2 = await trackUploadedDocumentKey(doc2Id);

    const batch2 = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${doc2Id}/import-batch`,
        headers: alice.mutationHeaders,
        payload: { defaultFinancialAccountId: account.id },
      })
    ).json() as ImportBatchDetailDto;
    expect(batch2.batch.isDuplicateDocument).toBe(true);
    expect(batch2.batch.duplicateOfDocumentId).toBe(doc1Id);
    expect(batch2.items[0]?.possibleDuplicate).toBe(true);

    // Concurrent confirm vs cancel: exactly ONE wins (200) and the other loses (409), with consistent DB + MinIO state.
    const [raceConfirm, raceCancel] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/import-batches/${batch2.batch.id}/confirm`,
        headers: alice.mutationHeaders,
        payload: { idempotencyKey: 'race-confirm-key-002' },
      }),
      app.inject({
        method: 'POST',
        url: `/import-batches/${batch2.batch.id}/cancel`,
        headers: alice.mutationHeaders,
        payload: {},
      }),
    ]);

    expect([raceConfirm.statusCode, raceCancel.statusCode].sort()).toEqual([200, 409]);
    if (raceConfirm.statusCode === 200) {
      expect(await fileStorage.objectExists(storageKey2)).toBe(true);
    } else {
      expect(await fileStorage.objectExists(storageKey2)).toBe(false);
    }

    await app.close();
  });

  it('safely handles malicious/malformed outputs, timeouts, and exceptions from DocumentExtractorPort without affecting ledger (SEC-08, Scenario 7)', async () => {
    const maliciousExtractor: DocumentExtractorPort = {
      async extract() {
        return {
          items: [
            {
              type: 'expense',
              description: '<script>alert("xss")</script>Mercado Seguro',
              amountCents: 4200,
              occurredOn: '2026-03-10',
            },
            {
              type: 'expense',
              description: 'Valor negativo',
              amountCents: -999,
              occurredOn: '2026-03-10',
            },
            {
              type: 'expense',
              description: 'Data invalida',
              amountCents: 1000,
              occurredOn: '2026-02-31',
            },
          ],
        };
      },
    };

    const app = await buildApp({
      pool,
      fileStorage,
      documentExtractor: maliciousExtractor,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const pdf = createSyntheticTextPdf([['10/03/2026 Placeholder 10,00']]);
    const multipart = buildMultipartPdf('malicioso.pdf', 'statement', pdf);
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const docId = (uploadRes.json() as UploadImportedDocumentResponse).document.id;
    await trackUploadedDocumentKey(docId);

    const batchRes = await app.inject({
      method: 'POST',
      url: `/imported-documents/${docId}/import-batch`,
      headers: alice.mutationHeaders,
      payload: {},
    });
    expect(batchRes.statusCode).toBe(201);
    const detail = batchRes.json() as ImportBatchDetailDto;
    expect(detail.batch.status).toBe('ready_for_review');
    expect(detail.items).toHaveLength(1);
    expect(detail.items[0]!.description).toBe('Mercado Seguro');
    expect(detail.items[0]!.description).not.toContain('<script>');
    expect(detail.batch.warnings.some((w) => w.includes('2 itens com dados inválidos'))).toBe(true);

    const txRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    expect(txRes.json().transactions).toHaveLength(0);
    await app.close();

    // Timeout and unexpected parser exception both mark batch failed cleanly with zero ledger impact.
    const timeoutExtractor: DocumentExtractorPort = {
      async extract() {
        throw new DocumentExtractionError(
          'A extração do PDF excedeu o tempo limite permitido. Tente novamente com um arquivo menor.',
        );
      },
    };
    const timeoutApp = await buildApp({
      pool,
      fileStorage,
      documentExtractor: timeoutExtractor,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const bob = await registerTestUser(timeoutApp, 'Bob', 'bob@example.com');
    const upload2 = await timeoutApp.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...bob.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const doc2Id = (upload2.json() as UploadImportedDocumentResponse).document.id;
    await trackUploadedDocumentKey(doc2Id);

    const timeoutBatch = (
      await timeoutApp.inject({
        method: 'POST',
        url: `/imported-documents/${doc2Id}/import-batch`,
        headers: bob.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;
    expect(timeoutBatch.batch.status).toBe('failed');
    expect(timeoutBatch.batch.errorMessage).toContain('tempo limite');
    await timeoutApp.close();

    const crashingExtractor: DocumentExtractorPort = {
      async extract() {
        throw new Error('SECRET_INTERNAL_PARSER_STACK_DETAIL');
      },
    };
    const crashingApp = await buildApp({
      pool,
      fileStorage,
      documentExtractor: crashingExtractor,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const carol = await registerTestUser(crashingApp, 'Carol', 'carol@example.com');
    const upload3 = await crashingApp.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...carol.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const doc3Id = (upload3.json() as UploadImportedDocumentResponse).document.id;
    await trackUploadedDocumentKey(doc3Id);

    const failDetail = (
      await crashingApp.inject({
        method: 'POST',
        url: `/imported-documents/${doc3Id}/import-batch`,
        headers: carol.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;
    expect(failDetail.batch.status).toBe('failed');
    expect(failDetail.items).toHaveLength(0);
    expect(failDetail.batch.errorMessage).not.toContain('SECRET_INTERNAL_PARSER_STACK_DETAIL');

    await crashingApp.close();
  });

  it('enforces DP-03: immediate PDF removal on cancel, auto-cancel on manual PDF delete, and 7-day abandoned cleanup', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const pdf = createSyntheticTextPdf([['10/03/2026 Compra Teste 50,00']]);
    const multipart = buildMultipartPdf('cancelar.pdf', 'statement', pdf);

    // 1. Immediate deletion upon cancel.
    const uploadCancel = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const cancelDocId = (uploadCancel.json() as UploadImportedDocumentResponse).document.id;
    const cancelStorageKey = await trackUploadedDocumentKey(cancelDocId);

    const cancelBatch = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${cancelDocId}/import-batch`,
        headers: alice.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;

    expect(await fileStorage.objectExists(cancelStorageKey)).toBe(true);

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/import-batches/${cancelBatch.batch.id}/cancel`,
      headers: alice.mutationHeaders,
      payload: {},
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().batch.status).toBe('cancelled');
    expect(await fileStorage.objectExists(cancelStorageKey)).toBe(false);

    // 2. Manual DELETE of PDF while an open unconfirmed batch exists auto-cancels that batch.
    const uploadManualDel = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const manualDelDocId = (uploadManualDel.json() as UploadImportedDocumentResponse).document.id;
    const manualDelKey = await trackUploadedDocumentKey(manualDelDocId);
    const manualDelBatch = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${manualDelDocId}/import-batch`,
        headers: alice.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${manualDelDocId}`,
      headers: alice.mutationHeaders,
    });
    expect(delRes.statusCode).toBe(204);
    expect(await fileStorage.objectExists(manualDelKey)).toBe(false);

    const autoCancelledBatch = await app.inject({
      method: 'GET',
      url: `/import-batches/${manualDelBatch.batch.id}`,
      headers: { cookie: alice.cookie },
    });
    expect(autoCancelledBatch.json().batch.status).toBe('cancelled');

    // 3. 7-day abandoned cleanup: 8-day-old batch cleaned, 2-day-old batch preserved.
    const uploadOld = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const oldDocId = (uploadOld.json() as UploadImportedDocumentResponse).document.id;
    const oldStorageKey = await trackUploadedDocumentKey(oldDocId);
    const oldBatch = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${oldDocId}/import-batch`,
        headers: alice.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;

    const uploadRecent = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const recentDocId = (uploadRecent.json() as UploadImportedDocumentResponse).document.id;
    const recentStorageKey = await trackUploadedDocumentKey(recentDocId);
    const recentBatch = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${recentDocId}/import-batch`,
        headers: alice.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;

    await pool.query(
      `UPDATE import_batches SET created_at = NOW() - INTERVAL '8 days' WHERE id = $1`,
      [oldBatch.batch.id],
    );
    await pool.query(
      `UPDATE import_batches SET created_at = NOW() - INTERVAL '2 days' WHERE id = $1`,
      [recentBatch.batch.id],
    );

    const cleanupResult = await cleanupAbandonedImportBatches({ db, fileStorage });
    expect(cleanupResult.cleanedBatchesCount).toBe(1);
    expect(cleanupResult.deletedObjectsCount).toBe(1);

    expect(await fileStorage.objectExists(oldStorageKey)).toBe(false);
    expect(await fileStorage.objectExists(recentStorageKey)).toBe(true);

    const oldBatchAfter = await app.inject({
      method: 'GET',
      url: `/import-batches/${oldBatch.batch.id}`,
      headers: { cookie: alice.cookie },
    });
    expect(oldBatchAfter.json().batch.status).toBe('cancelled');

    const recentBatchAfter = await app.inject({
      method: 'GET',
      url: `/import-batches/${recentBatch.batch.id}`,
      headers: { cookie: alice.cookie },
    });
    expect(recentBatchAfter.json().batch.status).toBe('ready_for_review');

    await app.close();
  });

  it('enforces CSRF (SEC-02), anti-IDOR 404 (SEC-03), PostgreSQL Core constraints, and zero raw PDF text in logs (SEC-09, Scenario 5)', async () => {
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

    const card = (
      await app.inject({
        method: 'POST',
        url: '/credit-cards',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Cartao Constraint',
          brand: 'visa',
          closingDay: 15,
          dueDay: 22,
        },
      })
    ).json().creditCard as CreditCardDto;

    const sensitiveThirdPartyMarker = 'CPF_TERCEIRO_98765432100_MARIA';
    const pdf = createSyntheticTextPdf([
      [`10/03/2026 Pix ${sensitiveThirdPartyMarker} -75,00`],
    ]);
    const multipart = buildMultipartPdf('extrato-terceiros.pdf', 'bank_extract', pdf);
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': multipart.contentType },
      payload: multipart.body,
    });
    const docId = (uploadRes.json() as UploadImportedDocumentResponse).document.id;
    const storageKey = await trackUploadedDocumentKey(docId);

    // Missing CSRF token on import-batch creation -> 403 (SEC-02).
    const noCsrfRes = await app.inject({
      method: 'POST',
      url: `/imported-documents/${docId}/import-batch`,
      headers: { cookie: alice.cookie, origin: TEST_ORIGIN },
      payload: {},
    });
    expect(noCsrfRes.statusCode).toBe(403);

    // Bob cannot create a batch from Alice's PDF (404).
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/imported-documents/${docId}/import-batch`,
          headers: bob.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    // Alice creates her batch.
    const aliceBatch = (
      await app.inject({
        method: 'POST',
        url: `/imported-documents/${docId}/import-batch`,
        headers: alice.mutationHeaders,
        payload: {},
      })
    ).json() as ImportBatchDetailDto;

    // Bob gets 404 on every batch endpoint.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/import-batches/${aliceBatch.batch.id}`,
          headers: { cookie: bob.cookie },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/import-batches/${aliceBatch.batch.id}/items/${aliceBatch.items[0]!.id}`,
          headers: bob.mutationHeaders,
          payload: { action: 'ignore' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/import-batches/${aliceBatch.batch.id}/confirm`,
          headers: bob.mutationHeaders,
          payload: { idempotencyKey: 'bob-attack-key-001' },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/import-batches/${aliceBatch.batch.id}/cancel`,
          headers: bob.mutationHeaders,
          payload: {},
        })
      ).statusCode,
    ).toBe(404);

    // PostgreSQL Core CHECK constraints on import_batch_items (currency_code = 'BRL', income cannot link credit_card_id).
    await expect(
      pool.query(
        `INSERT INTO import_batch_items (import_batch_id, owner_user_id, line_order, type, description, amount_cents, currency_code, occurred_on)
         VALUES ($1, $2, 99, 'expense', 'Bad Currency', 100, 'USD', '2026-03-10')`,
        [aliceBatch.batch.id, alice.user.id],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO import_batch_items (import_batch_id, owner_user_id, line_order, type, description, amount_cents, occurred_on, credit_card_id)
         VALUES ($1, $2, 98, 'income', 'Income On Card', 100, '2026-03-10', $3)`,
        [aliceBatch.batch.id, alice.user.id, card.id],
      ),
    ).rejects.toThrow();

    // Logs NEVER contain sensitive raw PDF text, storageKey, or cookies.
    const fullLogs = logChunks.join('');
    expect(fullLogs).not.toContain(sensitiveThirdPartyMarker);
    expect(fullLogs).not.toContain(storageKey);
    expect(fullLogs).not.toContain(alice.cookie);

    await app.close();
  });
});
