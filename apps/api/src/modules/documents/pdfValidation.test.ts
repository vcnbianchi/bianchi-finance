import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createMinimalValidPdf } from '../../test/testHelpers.js';
import {
  PdfValidationError,
  buildContentDispositionHeader,
  validateAndSanitizeFilename,
  validatePdfBuffer,
  validatePdfMimeType,
} from './pdfValidation.js';

describe('pdfValidation (SEC-05)', () => {
  it('accepts a valid PDF buffer (even mentioning /Encrypt in plain text) and computes exact SHA-256 and byte length', () => {
    const pdf = createMinimalValidPdf('Guide about /Encrypt keyword in text');
    const expectedHash = createHash('sha256').update(pdf).digest('hex');

    const result = validatePdfBuffer(pdf);
    expect(result.sizeBytes).toBe(pdf.length);
    expect(result.sha256Hash).toBe(expectedHash);
  });

  it('rejects empty files, non-PDF magic bytes, truncated/malformed PDFs, encrypted PDFs (including hex-escaped names), and >10 MB payloads', () => {
    expect(() => validatePdfBuffer(Buffer.alloc(0))).toThrow(PdfValidationError);
    expect(() => validatePdfBuffer(Buffer.from('Hello plain text', 'utf8'))).toThrow(
      'não é um PDF válido',
    );
    expect(() => validatePdfBuffer(Buffer.from('%PDF-9.9\nbroken', 'latin1'))).toThrow(
      'malformado ou corrompido',
    );
    expect(() => validatePdfBuffer(Buffer.from('%PDF-1.7\nno objects or eof', 'latin1'))).toThrow(
      'malformado ou incompleto',
    );
    // Rejects fake xref-only document with no indirect objects.
    expect(() => validatePdfBuffer(Buffer.from('%PDF-1.4\nxref\nGARBAGE\n%%EOF', 'latin1'))).toThrow(
      'malformado ou incompleto',
    );
    // Rejects PDF truncated after an earlier %%EOF (>1024 bytes of trailing incomplete update).
    const truncatedIncremental = Buffer.concat([
      createMinimalValidPdf(),
      Buffer.from('\n3 0 obj\n' + 'A'.repeat(1200), 'latin1'),
    ]);
    expect(() => validatePdfBuffer(truncatedIncremental)).toThrow('malformado ou incompleto');

    const encryptedPdf = Buffer.from(
      '%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n%%EOF',
      'latin1',
    );
    expect(() => validatePdfBuffer(encryptedPdf)).toThrow('criptografado ou protegido por senha');

    const hexEscapedEncryptedPdf = Buffer.from(
      '%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\ntrailer\n<< /Encryp#74 1 0 R >>\n%%EOF',
      'latin1',
    );
    expect(() => validatePdfBuffer(hexEscapedEncryptedPdf)).toThrow(
      'criptografado ou protegido por senha',
    );

    const oversized = Buffer.alloc(MAX_IMPORTED_DOCUMENT_SIZE_BYTES + 1, 0x20);
    oversized.write('%PDF-1.7\n', 0, 'ascii');
    try {
      validatePdfBuffer(oversized);
      expect.fail('Expected oversized PDF to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(PdfValidationError);
      expect((error as PdfValidationError).statusCode).toBe(413);
    }
  });

  it('validates MIME type and rejects path traversal, directory separators, and non-.pdf filenames', () => {
    expect(() => validatePdfMimeType('application/pdf')).not.toThrow();
    expect(() => validatePdfMimeType('APPLICATION/PDF')).not.toThrow();
    expect(() => validatePdfMimeType('text/plain')).toThrow(PdfValidationError);

    expect(validateAndSanitizeFilename('  Fatura Março 2026.pdf  ')).toBe('Fatura Março 2026.pdf');
    expect(() => validateAndSanitizeFilename('../../etc/passwd.pdf')).toThrow(PdfValidationError);
    expect(() => validateAndSanitizeFilename('..\\windows\\system32.pdf')).toThrow(
      PdfValidationError,
    );
    expect(() => validateAndSanitizeFilename('subdir/fatura.pdf')).toThrow(PdfValidationError);
    expect(() => validateAndSanitizeFilename('evil\0.pdf')).toThrow(PdfValidationError);
    expect(() => validateAndSanitizeFilename('.hidden.pdf')).toThrow(PdfValidationError);
    expect(() => validateAndSanitizeFilename('extrato.txt')).toThrow(PdfValidationError);
    expect(() => validateAndSanitizeFilename('.pdf')).toThrow(PdfValidationError);
  });

  it('builds safe attachment Content-Disposition header with ASCII fallback and RFC 5987 UTF-8 name', () => {
    const header = buildContentDispositionHeader('Fatura Março 2026.pdf');
    expect(header).toMatch(/^attachment; filename="Fatura Mar_o 2026\.pdf"; filename\*=UTF-8''/);
    expect(header).toContain(encodeURIComponent('Fatura Março 2026.pdf'));
  });
});
