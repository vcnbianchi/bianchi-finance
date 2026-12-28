import { MAX_IMPORTED_DOCUMENT_SIZE_BYTES } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import {
  PayloadTooLargeError,
  ValidationError,
} from '../../shared/domain/errors/domainError.js';
import { createMinimalValidPdf } from '../../test/testHelpers.js';
import { findBestDuplicateCandidate } from './domain/services/duplicateMatcher.js';
import {
  DocumentExtractionError,
  validateExtractionOutput,
} from './domain/services/extractorValidation.js';
import {
  buildContentDispositionHeader,
  validateAndSanitizeFilename,
  validatePdfBuffer,
  validatePdfMimeType,
} from './domain/services/pdfValidation.js';
import { parseFinancialLinesFromText } from './infrastructure/adapters/deterministicPdfExtractor.js';

describe('Documents Module — Pure Domain Services & Extractor (unit)', () => {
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

  it('sanitizes XSS/scripts and rejects malformed extractor envelopes (SEC-08)', () => {
    expect(() => validateExtractionOutput({ invalid: true })).toThrow(DocumentExtractionError);

    const result = validateExtractionOutput({
      items: [
        {
          type: 'expense',
          description: '<script>alert(1)</script> Supermercado Extra',
          amountCents: 15000,
          occurredOn: '2026-06-05',
        },
        {
          type: 'expense',
          description: 'Bad negative',
          amountCents: -500,
          occurredOn: '2026-06-05',
        },
      ],
      warnings: ['<b>Aviso</b> teste'],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.description).toBe('Supermercado Extra');
    expect(result.rejectedCount).toBe(1);
    expect(result.warnings[0]).toBe('Aviso teste');
  });

  it('matches duplicate candidates within ±3 day window by exact amount and destination/description', () => {
    const matched = findBestDuplicateCandidate(
      {
        type: 'expense',
        description: 'Supermercado Pao de Acucar',
        amountCents: 12550,
        occurredOn: '2026-06-10',
      },
      [
        {
          id: 'tx-1',
          type: 'expense',
          description: 'Pão de Açúcar',
          amountCents: 12550,
          occurredOn: '2026-06-12',
          financialAccountId: 'acc-1',
          creditCardId: null,
        },
      ],
      { financialAccountId: 'acc-1', creditCardId: null },
    );

    expect(matched?.id).toBe('tx-1');
  });

  it('parses Brazilian statement/extract/receipt lines deterministically', () => {
    const parsed = parseFinancialLinesFromText(
      [
        'Extrato Bancário 2026',
        'Saldo anterior R$ 1.000,00',
        '05/06/2026 Salario Empresa +R$ 5.000,00',
        '06/06/2026 Supermercado Dia -R$ 150,25',
      ].join('\n'),
      'bank_extract',
      '2026-06-15',
    );

    expect(parsed.items).toEqual([
      {
        type: 'income',
        description: 'Salario Empresa',
        amountCents: 500000,
        occurredOn: '2026-06-05',
      },
      {
        type: 'expense',
        description: 'Supermercado Dia',
        amountCents: 15025,
        occurredOn: '2026-06-06',
      },
    ]);
  });
});
