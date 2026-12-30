import { describe, expect, it } from 'vitest';
import { findBestDuplicateCandidate } from './domain/services/duplicateMatcher.js';
import { DocumentExtractionError, validateExtractionOutput } from './domain/services/extractorValidation.js';
import { parseFinancialLinesFromText } from './infrastructure/adapters/deterministicPdfExtractor.js';

describe('ImportBatches Module — Pure Domain Services & Extractor (unit)', () => {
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
          currencyCode: 'BRL',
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
      expect.objectContaining({
        type: 'income',
        description: 'Salario Empresa',
        amountCents: 500000,
        occurredOn: '2026-06-05',
      }),
      expect.objectContaining({
        type: 'expense',
        description: 'Supermercado Dia',
        amountCents: 15025,
        occurredOn: '2026-06-06',
      }),
    ]);
  });

  it('derives stable natural keys per bank + date + type + amount + normalized description + daily occurrence index', () => {
    const firstPeriod = parseFinancialLinesFromText(
      [
        'Itaú Unibanco - Extrato 2026',
        '05/06/2026 UBER TRIP -R$ 25,00',
        '05/06/2026 UBER TRIP -R$ 25,00',
        '10/06/2026 Supermercado Pão de Açúcar -R$ 150,00',
      ].join('\n'),
      'bank_extract',
      '2026-06-15',
    );

    const overlappingPeriod = parseFinancialLinesFromText(
      [
        'ITAU UNIBANCO - EXTRATO MENSAL 2026',
        '05/06/2026   uber   trip  -R$ 25,00',
        '05/06/2026 UBER TRIP -R$ 25,00',
        '10/06/2026 SUPERMERCADO PAO DE ACUCAR -R$ 150,00',
        '20/06/2026 Farmacia Drogasil -R$ 80,00',
      ].join('\n'),
      'bank_extract',
      '2026-06-30',
    );

    expect(firstPeriod.items).toHaveLength(3);
    expect(overlappingPeriod.items).toHaveLength(4);

    // Every item carries a 64-char hex SHA-256 natural key
    for (const item of [...firstPeriod.items, ...overlappingPeriod.items]) {
      expect((item as { importNaturalKey?: string }).importNaturalKey).toMatch(/^[0-9a-f]{64}$/);
    }

    // Two identical purchases on the same day get distinct natural keys (#1 vs #2)
    const firstUber1 = (firstPeriod.items[0] as { importNaturalKey?: string }).importNaturalKey;
    const firstUber2 = (firstPeriod.items[1] as { importNaturalKey?: string }).importNaturalKey;
    expect(firstUber1).not.toBe(firstUber2);

    // Re-extracting an overlapping period produces the exact same natural keys for the 3 overlapping lines
    expect((overlappingPeriod.items[0] as { importNaturalKey?: string }).importNaturalKey).toBe(firstUber1);
    expect((overlappingPeriod.items[1] as { importNaturalKey?: string }).importNaturalKey).toBe(firstUber2);
    expect((overlappingPeriod.items[2] as { importNaturalKey?: string }).importNaturalKey).toBe(
      (firstPeriod.items[2] as { importNaturalKey?: string }).importNaturalKey,
    );

    // Accented "Itaú" without "Unibanco" must still resolve bank='itau' (matching unaccented "Itau")
    const accentedItau = parseFinancialLinesFromText(
      ['Banco Itaú S.A. - Fatura 2026', '05/06/2026 UBER TRIP 25,00'].join('\n'),
      'statement',
      '2026-06-15',
    );
    const plainItau = parseFinancialLinesFromText(
      ['Banco Itau - Fatura 2026', '05/06/2026 UBER TRIP 25,00'].join('\n'),
      'statement',
      '2026-06-15',
    );
    expect(accentedItau.items[0]?.importNaturalKey).toBe(plainItau.items[0]?.importNaturalKey);
    expect(accentedItau.items[0]?.importNaturalKey).toBe(firstUber1);
  });
});
