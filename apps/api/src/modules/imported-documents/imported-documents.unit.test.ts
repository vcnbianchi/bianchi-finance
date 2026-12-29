import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import {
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

    const encrypted = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF',
      'latin1',
    );
    expect(() => validatePdfBuffer(encrypted)).toThrow(ValidationError);

    const oversized = Buffer.alloc(MAX_IMPORTED_DOCUMENT_SIZE_BYTES + 1);
    expect(() => validatePdfBuffer(oversized)).toThrow(PayloadTooLargeError);

    expect(buildContentDispositionHeader('fatura março.pdf')).toContain('attachment;');
  });
});
