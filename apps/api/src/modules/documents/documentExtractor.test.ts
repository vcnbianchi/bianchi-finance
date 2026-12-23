import { describe, expect, it } from 'vitest';
import { createSyntheticTextPdf } from '../../test/testHelpers.js';
import { DeterministicPdfExtractor } from './deterministicPdfExtractor.js';
import { DocumentExtractionError } from './documentExtractorPort.js';
import { validateExtractionOutput } from './extractorValidation.js';

describe('DocumentExtractorPort — Deterministic PDF Extractor & SEC-08 Validation (TASK-008)', () => {
  it('extracts selectable text from synthetic statement, bank_extract (including R$ - / R$ +), and receipt PDFs accurately', async () => {
    const extractor = new DeterministicPdfExtractor();

    // 1. Credit card statement (DD MMM + DD/MM/YYYY, skips summary totals)
    const statementPdf = createSyntheticTextPdf([
      [
        'FATURA CARTAO BIANCHI - MARCO 2026',
        '10/03/2026 Supermercado Sintetico R$ 150,00',
        '12 MAR Farmacia Central 85,40',
        'Total da fatura R$ 235,40',
        'Pagamento minimo R$ 35,00',
      ],
    ]);
    const statementOut = await extractor.extract({
      buffer: statementPdf,
      documentType: 'statement',
      filename: 'fatura-sintetica.pdf',
      referenceYear: 2026,
    });
    expect(statementOut.items).toEqual([
      {
        type: 'expense',
        description: 'Supermercado Sintetico',
        amountCents: 15000,
        occurredOn: '2026-03-10',
      },
      {
        type: 'expense',
        description: 'Farmacia Central',
        amountCents: 8540,
        occurredOn: '2026-03-12',
      },
    ]);

    // 2. Bank extract (+ / - / R$ - / R$ + / C / D and skips SALDO lines)
    const extractPdf = createSyntheticTextPdf([
      [
        'EXTRATO BANCARIO 03/2026',
        '01/03/2026 SALDO ANTERIOR 1.000,00',
        '05/03/2026 Salario Empresa XPTO R$ +5.500,00',
        '06/03/2026 Pix Enviado Aluguel R$ -1.800,00',
        '07/03/2026 Padaria Bairro 32,50 D',
        '08/03/2026 Rendimento CDB 45,10 C',
        '31/03/2026 SALDO FINAL 4.712,60',
      ],
    ]);
    const extractOut = await extractor.extract({
      buffer: extractPdf,
      documentType: 'bank_extract',
      filename: 'extrato-sintetico.pdf',
      referenceYear: 2026,
    });
    expect(extractOut.items).toEqual([
      {
        type: 'income',
        description: 'Salario Empresa XPTO',
        amountCents: 550000,
        occurredOn: '2026-03-05',
      },
      {
        type: 'expense',
        description: 'Pix Enviado Aluguel',
        amountCents: 180000,
        occurredOn: '2026-03-06',
      },
      {
        type: 'expense',
        description: 'Padaria Bairro',
        amountCents: 3250,
        occurredOn: '2026-03-07',
      },
      {
        type: 'income',
        description: 'Rendimento CDB',
        amountCents: 4510,
        occurredOn: '2026-03-08',
      },
    ]);

    // 3. Receipt (cupom fiscal fallback with merchant + date + VALOR TOTAL)
    const receiptPdf = createSyntheticTextPdf([
      [
        'CUPOM FISCAL ELETRONICO',
        'Restaurante Sabor Local LTDA',
        'Data: 14/03/2026',
        'VALOR TOTAL R$ 89,90',
      ],
    ]);
    const receiptOut = await extractor.extract({
      buffer: receiptPdf,
      documentType: 'receipt',
      filename: 'cupom-sintetico.pdf',
      referenceYear: 2026,
    });
    expect(receiptOut.items).toEqual([
      {
        type: 'expense',
        description: 'Restaurante Sabor Local LTDA',
        amountCents: 8990,
        occurredOn: '2026-03-14',
      },
    ]);
  });

  it('enforces maxPages, maxTextChars memory cap, and timeout limits cleanly (T-04)', async () => {
    const threePagePdf = createSyntheticTextPdf([
      ['10/03/2026 Item Pagina 1 10,00'],
      ['11/03/2026 Item Pagina 2 20,00'],
      ['12/03/2026 Item Pagina 3 30,00'],
    ]);

    const pageLimitedExtractor = new DeterministicPdfExtractor({ maxPages: 2 });
    await expect(
      pageLimitedExtractor.extract({
        buffer: threePagePdf,
        documentType: 'statement',
        filename: 'muitas-paginas.pdf',
      }),
    ).rejects.toThrow(DocumentExtractionError);

    const textLimitedExtractor = new DeterministicPdfExtractor({ maxTextChars: 20 });
    await expect(
      textLimitedExtractor.extract({
        buffer: threePagePdf,
        documentType: 'statement',
        filename: 'muito-texto.pdf',
      }),
    ).rejects.toThrow('limite máximo de memória');

    const timeoutExtractor = new DeterministicPdfExtractor({ timeoutMs: 0 });
    await expect(
      timeoutExtractor.extract({
        buffer: threePagePdf,
        documentType: 'statement',
        filename: 'timeout.pdf',
      }),
    ).rejects.toThrow('tempo limite');
  });

  it('sanitizes XSS payloads and rejects malformed extractor outputs safely (SEC-08, Scenario 7)', () => {
    const result = validateExtractionOutput({
      items: [
        {
          type: 'expense',
          description: '<script>alert(1)</script> Padaria <b>Central</b>',
          amountCents: 2550,
          occurredOn: '2026-03-10',
        },
        {
          type: 'expense',
          description: '<script>onlyScript()</script>',
          amountCents: 1000,
          occurredOn: '2026-03-10',
        },
        {
          type: 'expense',
          description: 'Negative amount',
          amountCents: -500,
          occurredOn: '2026-03-10',
        },
        {
          type: 'expense',
          description: 'NaN amount',
          amountCents: Number.NaN,
          occurredOn: '2026-03-10',
        },
        {
          type: 'expense',
          description: 'Invalid calendar date',
          amountCents: 1200,
          occurredOn: '2026-02-30',
        },
        {
          type: 'transfer',
          description: 'Invalid type for import',
          amountCents: 1200,
          occurredOn: '2026-03-10',
        },
      ],
    });

    expect(result.items).toEqual([
      {
        type: 'expense',
        description: 'Padaria Central',
        amountCents: 2550,
        occurredOn: '2026-03-10',
      },
    ]);
    expect(result.rejectedCount).toBe(5);
    expect(result.warnings.some((w) => w.includes('5 itens com dados inválidos'))).toBe(true);

    expect(() => validateExtractionOutput('not-an-object')).toThrow(DocumentExtractionError);
  });
});
