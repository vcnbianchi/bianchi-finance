import { GetBucketPolicyCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import {
  MAX_IMPORTED_DOCUMENT_SIZE_BYTES,
  type FinancialAccountDto,
  type ImportedDocumentDto,
  type UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { loadEnv } from '../../config/env.js';
import { TEST_ORIGIN, createMinimalValidPdf, registerTestUser } from '../../test/testHelpers.js';
import type { FileStoragePort } from './fileStoragePort.js';
import { createS3FileStorageFromEnv } from './s3FileStorage.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const env = loadEnv();
const TEST_S3_BUCKET = 'bianchi-finance-documents-test';

function buildMultipartPayload(params: {
  boundary?: string;
  fields?: Record<string, string>;
  file?: {
    fieldName?: string;
    filename: string;
    contentType: string;
    content: Buffer;
  };
}): { body: Buffer; contentType: string } {
  const boundary = params.boundary ?? '----BianchiFinanceTestBoundary987654';
  const chunks: Buffer[] = [];

  for (const [key, value] of Object.entries(params.fields ?? {})) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
        'utf8',
      ),
    );
  }

  if (params.file) {
    const fieldName = params.file.fieldName ?? 'file';
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${params.file.filename}"\r\nContent-Type: ${params.file.contentType}\r\n\r\n`,
        'utf8',
      ),
    );
    chunks.push(params.file.content);
    chunks.push(Buffer.from('\r\n', 'utf8'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Imported Documents — Private PDF Upload, Storage & Security (TASK-007)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  const fileStorage = createS3FileStorageFromEnv(env, { bucket: TEST_S3_BUCKET });

  const rawS3Client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  });

  const uploadedKeysToCleanup = new Set<string>();

  beforeAll(async () => {
    await fileStorage.ensureBucket();
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE imported_documents, transactions, installment_purchases, statements, credit_cards, financial_accounts, categories, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await fileStorage.deleteObject(key).catch(() => undefined);
    }
    fileStorage.destroy();
    rawS3Client.destroy();
    await pool.end();
  });

  it('uploads valid PDF to private MinIO bucket with UUID key, computes SHA-256, flags per-user duplicates even after prior deletion, and never leaks storageKey (SEC-05)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const pdfBytes = createMinimalValidPdf('Fatura Cartao Sintetica Marco 2026');
    const expectedSha256 = createHash('sha256').update(pdfBytes).digest('hex');

    const payload = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'fatura-marco-2026.pdf',
        contentType: 'application/pdf',
        content: pdfBytes,
      },
    });

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: {
        ...alice.mutationHeaders,
        'content-type': payload.contentType,
      },
      payload: payload.body,
    });

    expect(uploadRes.statusCode).toBe(201);
    const uploadBody = uploadRes.json() as UploadImportedDocumentResponse & Record<string, unknown>;
    expect(uploadBody.isDuplicateUpload).toBe(false);
    expect(uploadBody.duplicateOfDocumentId).toBeNull();
    expect(uploadBody.document.documentType).toBe('statement');
    expect(uploadBody.document.originalFilename).toBe('fatura-marco-2026.pdf');
    expect(uploadBody.document.mimeType).toBe('application/pdf');
    expect(uploadBody.document.sizeBytes).toBe(pdfBytes.length);
    expect(uploadBody.document.sha256Hash).toBe(expectedSha256);

    // Ensure storageKey is NEVER leaked in DTOs.
    expect('storageKey' in uploadBody.document).toBe(false);
    expect('storage_key' in uploadBody.document).toBe(false);
    expect(JSON.stringify(uploadBody)).not.toContain('storageKey');
    expect(JSON.stringify(uploadBody)).not.toContain('storage_key');

    // Verify UUID key exists in PostgreSQL and real MinIO storage.
    const dbRow = await pool.query<{ storage_key: string; owner_user_id: string }>(
      'SELECT storage_key, owner_user_id FROM imported_documents WHERE id = $1',
      [uploadBody.document.id],
    );
    const storageKey = dbRow.rows[0]?.storage_key;
    expect(storageKey).toBeDefined();
    expect(storageKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(storageKey).not.toContain('fatura-marco-2026');
    uploadedKeysToCleanup.add(storageKey!);

    expect(await fileStorage.objectExists(storageKey!)).toBe(true);

    // Confirm bucket has NO public policy and direct unauthenticated HTTP GET is denied (403).
    await expect(
      rawS3Client.send(new GetBucketPolicyCommand({ Bucket: TEST_S3_BUCKET })),
    ).rejects.toThrow();

    const directPublicResponse = await fetch(`${env.S3_ENDPOINT}/${TEST_S3_BUCKET}/${storageKey}`);
    expect(directPublicResponse.status).toBe(403);

    // Delete first PDF for privacy (SEC-06), then re-upload same PDF: must STILL warn duplicate (Scenario 5 + 6).
    const deleteFirst = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${uploadBody.document.id}`,
      headers: alice.mutationHeaders,
    });
    expect(deleteFirst.statusCode).toBe(204);

    const dupRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: {
        ...alice.mutationHeaders,
        'content-type': payload.contentType,
      },
      payload: payload.body,
    });
    expect(dupRes.statusCode).toBe(201);
    const dupBody = dupRes.json() as UploadImportedDocumentResponse;
    expect(dupBody.isDuplicateUpload).toBe(true);
    expect(dupBody.duplicateOfDocumentId).toBe(uploadBody.document.id);

    const dupDbRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [dupBody.document.id],
    );
    if (dupDbRow.rows[0]?.storage_key) {
      uploadedKeysToCleanup.add(dupDbRow.rows[0].storage_key);
    }

    // Uploading exact same PDF for Bob must NOT be flagged as duplicate (per-user SHA-256 isolation).
    const bobRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: {
        ...bob.mutationHeaders,
        'content-type': payload.contentType,
      },
      payload: payload.body,
    });
    expect(bobRes.statusCode).toBe(201);
    const bobBody = bobRes.json() as UploadImportedDocumentResponse;
    expect(bobBody.isDuplicateUpload).toBe(false);
    expect(bobBody.duplicateOfDocumentId).toBeNull();

    const bobDbRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [bobBody.document.id],
    );
    if (bobDbRow.rows[0]?.storage_key) {
      uploadedKeysToCleanup.add(bobDbRow.rows[0].storage_key);
    }

    // Listing only shows Alice's active document (excluding deleted one) and never exposes storageKey.
    const listAlice = await app.inject({
      method: 'GET',
      url: '/imported-documents',
      headers: { cookie: alice.cookie },
    });
    expect(listAlice.statusCode).toBe(200);
    const aliceDocs = listAlice.json().documents as ImportedDocumentDto[];
    expect(aliceDocs).toHaveLength(1);
    expect(aliceDocs[0]?.id).toBe(dupBody.document.id);
    expect(aliceDocs.every((doc) => !('storageKey' in doc))).toBe(true);

    await app.close();
  });

  it('rejects fake PDFs, wrong MIME, encrypted PDFs, path traversal filenames, malformed multipart, >10 MB payloads, and missing CSRF without writing to DB or MinIO (SEC-02, SEC-05)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const beforeObjects = await rawS3Client.send(
      new ListObjectsV2Command({ Bucket: TEST_S3_BUCKET }),
    );
    const objectCountBefore = beforeObjects.Contents?.length ?? 0;

    // 1. Fake .pdf (plain text with application/pdf MIME)
    const fakePdf = buildMultipartPayload({
      fields: { documentType: 'bank_extract' },
      file: {
        filename: 'extrato-falso.pdf',
        contentType: 'application/pdf',
        content: Buffer.from('Isto nao e um arquivo PDF real', 'utf8'),
      },
    });
    const fakeRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': fakePdf.contentType },
      payload: fakePdf.body,
    });
    expect(fakeRes.statusCode).toBe(400);
    expect(fakeRes.json().error).toContain('PDF válido');

    // 2. Wrong MIME type
    const wrongMime = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: 'cupom.pdf',
        contentType: 'text/plain',
        content: createMinimalValidPdf(),
      },
    });
    const wrongMimeRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': wrongMime.contentType },
      payload: wrongMime.body,
    });
    expect(wrongMimeRes.statusCode).toBe(400);

    // 3. Path traversal filenames (POSIX and Windows)
    const pathTraversal = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: '../../etc/passwd.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf(),
      },
    });
    const traversalRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': pathTraversal.contentType },
      payload: pathTraversal.body,
    });
    expect(traversalRes.statusCode).toBe(400);
    expect(traversalRes.json().error).toContain('Nome de arquivo inválido');

    const winTraversal = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: '..\\..\\secret.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf(),
      },
    });
    const winTraversalRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': winTraversal.contentType },
      payload: winTraversal.body,
    });
    expect(winTraversalRes.statusCode).toBe(400);
    expect(winTraversalRes.json().error).toContain('Nome de arquivo inválido');

    // 4. Encrypted PDF
    const encryptedPdf = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'protegido.pdf',
        contentType: 'application/pdf',
        content: Buffer.from(
          '%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n%%EOF',
          'latin1',
        ),
      },
    });
    const encryptedRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': encryptedPdf.contentType },
      payload: encryptedPdf.body,
    });
    expect(encryptedRes.statusCode).toBe(400);
    expect(encryptedRes.json().error).toContain('criptografado');

    // 5. Malformed multipart (missing boundary and truncated multipart body) -> 400 (never 500)
    const noBoundaryRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': 'multipart/form-data' },
      payload: Buffer.from('garbage', 'utf8'),
    });
    expect(noBoundaryRes.statusCode).toBe(400);
    expect(noBoundaryRes.json().error).toContain('Requisição de upload inválida');

    const truncatedMultipartRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: {
        ...alice.mutationHeaders,
        'content-type': 'multipart/form-data; boundary=----TruncatedBoundary',
      },
      payload: Buffer.from(
        '------TruncatedBoundary\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4',
        'utf8',
      ),
    });
    expect(truncatedMultipartRes.statusCode).toBe(400);
    expect(truncatedMultipartRes.json().error).toContain('Requisição de upload inválida');

    // 6. Payload exceeding 10 MB
    const oversizedBuffer = Buffer.concat([
      createMinimalValidPdf(),
      Buffer.alloc(MAX_IMPORTED_DOCUMENT_SIZE_BYTES + 256, 0x20),
    ]);
    const oversized = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'gigante.pdf',
        contentType: 'application/pdf',
        content: oversizedBuffer,
      },
    });
    const oversizedRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': oversized.contentType },
      payload: oversized.body,
    });
    expect(oversizedRes.statusCode).toBe(413);
    expect(oversizedRes.json().error).toContain('10 MB');

    // 7. Missing CSRF token on upload (SEC-02)
    const validPayload = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'ok.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf(),
      },
    });
    const noCsrfRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: {
        cookie: alice.cookie,
        origin: TEST_ORIGIN,
        'content-type': validPayload.contentType,
      },
      payload: validPayload.body,
    });
    expect(noCsrfRes.statusCode).toBe(403);

    // 8. Unauthenticated request
    const unauthRes = await app.inject({
      method: 'GET',
      url: '/imported-documents',
    });
    expect(unauthRes.statusCode).toBe(401);

    // Confirm nothing was persisted in PostgreSQL or MinIO.
    const countResult = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM imported_documents',
    );
    expect(Number(countResult.rows[0]?.count)).toBe(0);

    const afterObjects = await rawS3Client.send(
      new ListObjectsV2Command({ Bucket: TEST_S3_BUCKET }),
    );
    expect(afterObjects.Contents?.length ?? 0).toBe(objectCountBefore);

    await app.close();
  });

  it('serves authenticated download with required security headers to owner and returns 404 to other users (SEC-03, SEC-05, Scenario 3)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const bob = await registerTestUser(app, 'Bob', 'bob@example.com');

    const pdfBytes = createMinimalValidPdf('Extrato Privado Alice');
    const payload = buildMultipartPayload({
      fields: { documentType: 'bank_extract' },
      file: {
        filename: 'Extrato Março.pdf',
        contentType: 'application/pdf',
        content: pdfBytes,
      },
    });

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': payload.contentType },
      payload: payload.body,
    });
    const uploaded = uploadRes.json() as UploadImportedDocumentResponse;
    const dbRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [uploaded.document.id],
    );
    if (dbRow.rows[0]?.storage_key) {
      uploadedKeysToCleanup.add(dbRow.rows[0].storage_key);
    }

    // Owner download succeeds with exact binary and security headers.
    const ownerDownload = await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: alice.cookie },
    });
    expect(ownerDownload.statusCode).toBe(200);
    expect(ownerDownload.headers['content-type']).toBe('application/pdf');
    expect(ownerDownload.headers['content-disposition']).toMatch(/^attachment;/);
    expect(ownerDownload.headers['x-content-type-options']).toBe('nosniff');
    expect(ownerDownload.headers['cache-control']).toBe('private, no-store');
    expect(ownerDownload.rawPayload.equals(pdfBytes)).toBe(true);

    // Another authenticated user gets 404 on download and delete (anti-IDOR).
    const bobDownload = await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: bob.cookie },
    });
    expect(bobDownload.statusCode).toBe(404);

    const bobDelete = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${uploaded.document.id}`,
      headers: bob.mutationHeaders,
    });
    expect(bobDelete.statusCode).toBe(404);

    // Storage object is still intact after Bob's blocked delete attempt.
    expect(await fileStorage.objectExists(dbRow.rows[0]!.storage_key)).toBe(true);

    await app.close();
  });

  it('physically deletes object from MinIO on DELETE while preserving confirmed transactions (SEC-06)', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    // Create account + confirmed transaction for Alice.
    const account = (
      await app.inject({
        method: 'POST',
        url: '/financial-accounts',
        headers: alice.mutationHeaders,
        payload: {
          name: 'Conta Principal',
          type: 'checking',
          bankCode: 'nubank',
          initialBalanceCents: 100000,
        },
      })
    ).json().account as FinancialAccountDto;

    const txRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: alice.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Supermercado Confirmado',
        amountCents: 15000,
        occurredOn: '2026-03-10',
        financialAccountId: account.id,
      },
    });
    expect(txRes.statusCode).toBe(201);
    const createdTxId = txRes.json().transaction.id as string;

    // Upload PDF for Alice.
    const payload = buildMultipartPayload({
      fields: { documentType: 'receipt' },
      file: {
        filename: 'cupom-mercado.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf('Cupom Fiscal Mercado'),
      },
    });
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': payload.contentType },
      payload: payload.body,
    });
    expect(uploadRes.statusCode).toBe(201);
    const uploaded = uploadRes.json() as UploadImportedDocumentResponse;

    const dbRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [uploaded.document.id],
    );
    const storageKey = dbRow.rows[0]!.storage_key;
    expect(await fileStorage.objectExists(storageKey)).toBe(true);

    // Delete document.
    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${uploaded.document.id}`,
      headers: alice.mutationHeaders,
    });
    expect(deleteRes.statusCode).toBe(204);

    // Verify physical removal directly in MinIO (SEC-06).
    expect(await fileStorage.objectExists(storageKey)).toBe(false);

    // Verify soft metadata marker in DB and 404 on download/list exclusion.
    const deletedRow = await pool.query<{ deleted_at: Date | null }>(
      'SELECT deleted_at FROM imported_documents WHERE id = $1',
      [uploaded.document.id],
    );
    expect(deletedRow.rows[0]?.deleted_at).not.toBeNull();

    const downloadAfterDelete = await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: alice.cookie },
    });
    expect(downloadAfterDelete.statusCode).toBe(404);

    // Verify confirmed transaction remains completely untouched.
    const txListRes = await app.inject({
      method: 'GET',
      url: '/transactions',
      headers: { cookie: alice.cookie },
    });
    expect(txListRes.statusCode).toBe(200);
    expect(txListRes.json().transactions).toHaveLength(1);
    expect(txListRes.json().transactions[0].id).toBe(createdTxId);
    expect(txListRes.json().transactions[0].amountCents).toBe(15000);

    await app.close();
  });

  it('never leaks raw PDF content, storageKey, cookies, or stack traces in logs or HTTP 500 responses (SEC-09, Scenario 5)', async () => {
    const logChunks: string[] = [];
    const logStream = new PassThrough();
    logStream.on('data', (chunk: Buffer) => {
      logChunks.push(chunk.toString('utf8'));
    });

    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'info',
      logStream,
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');

    const sensitiveSentinel = 'CPF_TERCEIRO_SENSIVEL_99988877766';
    const payload = buildMultipartPayload({
      fields: { documentType: 'statement' },
      file: {
        filename: 'fatura-sigilosa.pdf',
        contentType: 'application/pdf',
        content: createMinimalValidPdf(sensitiveSentinel),
      },
    });

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...alice.mutationHeaders, 'content-type': payload.contentType },
      payload: payload.body,
    });
    const uploaded = uploadRes.json() as UploadImportedDocumentResponse;
    const dbRow = await pool.query<{ storage_key: string }>(
      'SELECT storage_key FROM imported_documents WHERE id = $1',
      [uploaded.document.id],
    );
    const storageKey = dbRow.rows[0]!.storage_key;
    uploadedKeysToCleanup.add(storageKey);

    await app.inject({
      method: 'GET',
      url: `/imported-documents/${uploaded.document.id}/download`,
      headers: { cookie: alice.cookie },
    });

    await app.inject({
      method: 'DELETE',
      url: `/imported-documents/${uploaded.document.id}`,
      headers: alice.mutationHeaders,
    });

    const fullLog = logChunks.join('');
    expect(fullLog).not.toContain(sensitiveSentinel);
    expect(fullLog).not.toContain(storageKey);
    expect(fullLog).not.toContain(env.S3_SECRET_ACCESS_KEY);
    expect(fullLog).not.toContain(alice.cookie);

    await app.close();

    // Verify internal storage failure never exposes stack trace or S3 Key in HTTP response or logs (SEC-09).
    const errorLogChunks: string[] = [];
    const errorLogStream = new PassThrough();
    errorLogStream.on('data', (chunk: Buffer) => {
      errorLogChunks.push(chunk.toString('utf8'));
    });

    const leakedStorageKeySentinel = '99999999-9999-4999-8999-999999999999';
    const failingStorage: FileStoragePort = {
      async putObject() {
        const err = Object.assign(new Error('Simulated MinIO failure'), {
          Key: leakedStorageKeySentinel,
          Resource: `/private-bucket/${leakedStorageKeySentinel}`,
        });
        throw err;
      },
      async getObject() {
        return null;
      },
      async deleteObject() {},
      async objectExists() {
        return false;
      },
    };

    const failingApp = await buildApp({
      pool,
      fileStorage: failingStorage,
      logLevel: 'error',
      logStream: errorLogStream,
      allowedOrigin: TEST_ORIGIN,
    });
    const carol = await registerTestUser(failingApp, 'Carol', 'carol@example.com');

    const failRes = await failingApp.inject({
      method: 'POST',
      url: '/imported-documents',
      headers: { ...carol.mutationHeaders, 'content-type': payload.contentType },
      payload: payload.body,
    });

    expect(failRes.statusCode).toBe(500);
    const failBody = failRes.json() as Record<string, unknown>;
    expect(failBody.error).toBe('Erro interno inesperado. Tente novamente mais tarde.');
    expect(typeof failBody.requestId).toBe('string');
    expect(failRes.body).not.toContain('Simulated MinIO failure');
    expect(failRes.body).not.toContain('stack');
    expect(failRes.body).not.toContain(leakedStorageKeySentinel);

    const errorLogs = errorLogChunks.join('');
    expect(errorLogs).not.toContain(leakedStorageKeySentinel);
    expect(errorLogs).not.toContain(sensitiveSentinel);

    await failingApp.close();
  });

  it('enforces PostgreSQL Core constraints (UUID storage_key, hex sha256_hash, type, size, mime) and production env security', async () => {
    const app = await buildApp({
      pool,
      fileStorage,
      logLevel: 'silent',
      allowedOrigin: TEST_ORIGIN,
    });
    const alice = await registerTestUser(app, 'Alice', 'alice@example.com');
    const validHash = 'a'.repeat(64);
    const validKey = '11111111-1111-4111-8111-111111111111';

    await expect(
      pool.query(
        `INSERT INTO imported_documents (owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
         VALUES ($1, 'invalid_type', 'doc.pdf', 'application/pdf', 100, $2, $3)`,
        [alice.user.id, validKey, validHash],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO imported_documents (owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
         VALUES ($1, 'statement', 'doc.pdf', 'application/pdf', 0, $2, $3)`,
        [alice.user.id, validKey, validHash],
      ),
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO imported_documents (owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
         VALUES ($1, 'statement', 'doc.pdf', 'text/plain', 100, $2, $3)`,
        [alice.user.id, validKey, validHash],
      ),
    ).rejects.toThrow();

    // Non-UUID storage_key is rejected by PostgreSQL uuid type.
    await expect(
      pool.query(
        `INSERT INTO imported_documents (owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
         VALUES ($1, 'statement', 'doc.pdf', 'application/pdf', 100, '../../etc/passwd-not-a-uuid-at-all-1234', $2)`,
        [alice.user.id, validHash],
      ),
    ).rejects.toThrow();

    // Non-hex 64-char sha256_hash is rejected by CHECK constraint.
    await expect(
      pool.query(
        `INSERT INTO imported_documents (owner_user_id, document_type, original_filename, mime_type, size_bytes, storage_key, sha256_hash)
         VALUES ($1, 'statement', 'doc.pdf', 'application/pdf', 100, $2, $3)`,
        [alice.user.id, validKey, 'z'.repeat(64)],
      ),
    ).rejects.toThrow();

    // Production env refuses local dev defaults and non-HTTPS S3 endpoint.
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
      }),
    ).toThrow();

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://prod_user:strong_prod_secret@db.internal:5432/bianchi',
      S3_ENDPOINT: 'https://s3.sa-east-1.amazonaws.com',
      S3_REGION: 'sa-east-1',
      S3_BUCKET: 'bianchi-prod-private',
      S3_ACCESS_KEY_ID: 'AKIA_PROD_KEY',
      S3_SECRET_ACCESS_KEY: 'super_secret_prod_key',
      S3_SERVER_SIDE_ENCRYPTION: 'AES256',
    });
    expect(prodEnv.S3_SERVER_SIDE_ENCRYPTION).toBe('AES256');

    await app.close();
  });
});
