import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  ERROR_CODES,
  ExternalServiceError,
  PayloadTooLargeError,
  ValidationError,
} from '../../shared/domain/errors/domainError.js';
import { createMinimalValidPdf } from '../../test/testHelpers.js';
import {
  buildContentDispositionHeader,
  validateAndSanitizeFilename,
  validatePdfBuffer,
  validatePdfMimeType,
} from './domain/services/pdfValidation.js';
import { ObjectStorageFileStorage } from './infrastructure/adapters/objectStorageFileStorage.js';

describe('ImportedDocuments Module — Pure PDF Validation (unit)', () => {
  it('validates PDF MIME, filenames (anti-path-traversal), magic bytes, encryption, and size cap (SEC-05)', () => {
    expect(() => validatePdfMimeType('application/pdf')).not.toThrow();
    expect(() => validatePdfMimeType('image/png')).toThrow(ValidationError);

    expect(validateAndSanitizeFilename('Fatura Itau 2026.pdf')).toBe('Fatura Itau 2026.pdf');
    expect(() => validateAndSanitizeFilename('../evil.pdf')).toThrow(ValidationError);
    expect(() => validateAndSanitizeFilename('script.exe')).toThrow(ValidationError);

    const validPdf = createMinimalValidPdf('Test');
    expect(validatePdfBuffer(validPdf).sha256Hash).toMatch(/^[0-9a-f]{64}$/);
    expect(() => validatePdfBuffer(Buffer.from('not a pdf'))).toThrow(ValidationError);

    const encrypted = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF', 'latin1');
    expect(() => validatePdfBuffer(encrypted)).toThrow(ValidationError);

    const oversized = Buffer.alloc(MAX_IMPORTED_DOCUMENT_SIZE_BYTES + 1);
    expect(() => validatePdfBuffer(oversized)).toThrow(PayloadTooLargeError);

    expect(buildContentDispositionHeader('fatura março.pdf')).toContain('attachment;');
  });

  it('wraps unexpected MinIO/object-storage transport failures in ExternalServiceError (503)', async () => {
    const storage = new ObjectStorageFileStorage({
      endpoint: 'http://127.0.0.1:9000',
      region: 'us-east-1',
      bucket: 'test-bucket',
      accessKeyId: 'test',
      secretAccessKey: 'test',
    });

    const client = (storage as unknown as { client: { send: (...args: unknown[]) => Promise<unknown> } }).client;
    vi.spyOn(client, 'send').mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(storage.getObject('missing-key')).rejects.toMatchObject({
      statusCode: 503,
      code: ERROR_CODES.EXTERNAL_SERVICE_ERROR,
    });

    vi.spyOn(client, 'send').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(storage.getObject('missing-key')).rejects.toBeInstanceOf(ExternalServiceError);

    storage.destroy();
  });

  it('checks MinIO/object-storage health without creating buckets, treating 200 and 404/NoSuchBucket as reachable and auth/network failures as down', async () => {
    const storage = new ObjectStorageFileStorage({
      endpoint: 'http://127.0.0.1:9000',
      region: 'us-east-1',
      bucket: 'test-bucket',
      accessKeyId: 'test',
      secretAccessKey: 'test',
    });

    const client = (storage as unknown as { client: { send: (...args: unknown[]) => Promise<unknown> } }).client;

    vi.spyOn(client, 'send').mockResolvedValueOnce({});
    expect(await storage.checkHealth()).toBe(true);

    // Clean install before first PDF upload: authentic S3/MinIO 404 (with requestId or NoSuchBucket) -> reachable
    vi.spyOn(client, 'send').mockRejectedValueOnce({
      name: 'NotFound',
      $metadata: { httpStatusCode: 404, requestId: 'req-s3-123' },
    });
    expect(await storage.checkHealth()).toBe(true);

    vi.spyOn(client, 'send').mockRejectedValueOnce({
      name: 'NoSuchBucket',
      $metadata: { httpStatusCode: 404 },
    });
    expect(await storage.checkHealth()).toBe(true);

    // Generic non-S3 HTTP 404 (no requestId and not NoSuchBucket) must report unhealthy
    vi.spyOn(client, 'send').mockRejectedValueOnce({
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    expect(await storage.checkHealth()).toBe(false);

    // Invalid credentials (403) must report unhealthy
    vi.spyOn(client, 'send').mockRejectedValueOnce({
      name: 'Forbidden',
      $metadata: { httpStatusCode: 403 },
    });
    expect(await storage.checkHealth()).toBe(false);

    // Network/timeout failure must report unhealthy without throwing
    vi.spyOn(client, 'send').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await storage.checkHealth()).toBe(false);

    storage.destroy();
  });
});
