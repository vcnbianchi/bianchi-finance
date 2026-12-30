import { createHash } from 'node:crypto';
import {
  DEFAULT_TIMEZONE,
  getTodayIsoDate,
  isValidIsoCalendarDate,
  parseCurrencyInputToCents,
  type BankCode,
  type ImportBatchItemType,
  type ImportedDocumentType,
} from '@bianchi-finance/shared';
import { getDocumentProxy } from 'unpdf';
import type {
  DocumentExtractionInput,
  DocumentExtractionOutput,
  DocumentExtractorPort,
} from '../../application/ports/documentExtractorPort.js';
import { DocumentExtractionError, type ExtractedCandidateItem } from '../../domain/services/extractorValidation.js';

export const MAX_PDF_PAGES = 50;
export const DEFAULT_EXTRACTION_TIMEOUT_MS = 10_000;
export const MAX_EXTRACTED_TEXT_CHARS = 500_000;

const PT_BR_MONTHS: Record<string, number> = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

const SUMMARY_LINE_PATTERNS = [
  /\bsaldo\s+(anterior|final|atual|do\s+dia|dispon[ií]vel|bloqueado)\b/i,
  /\btotal\s+(da\s+fatura|de\s+despesas|de\s+cr[eé]ditos|geral|a\s+pagar)\b/i,
  /\bpagamento\s+m[ií]nimo\b/i,
  /\blimite\s+(total|dispon[ií]vel|de\s+cr[eé]dito)\b/i,
  /\bfatura\s+anterior\b/i,
];

const INCOME_KEYWORDS_REGEX =
  /\b(sal[aá]rio|pix\s+recebido|ted\s+recebid[ao]|doc\s+recebid[ao]|cr[eé]dito|dep[oó]sito|rendimento|reembolso|estorno)\b/i;

const ITAU_IDENTIFIER_REGEX = /\b(itau|itaucard|unibanco)\b/i;

function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeDescriptionForNaturalKey(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectSourceBank(rawText: string, fallbackBank?: BankCode | null): string {
  if (ITAU_IDENTIFIER_REGEX.test(stripDiacritics(rawText))) {
    return 'itau';
  }
  return fallbackBank ?? 'unknown';
}

function hashImportItemNaturalKeyFromNormalized(input: {
  bank: string;
  occurredOn: string;
  type: ImportBatchItemType;
  amountCents: number;
  normalizedDescription: string;
  occurrenceIndex: number;
}): string {
  const canonical = `v1|${input.bank}|${input.occurredOn}|${input.type}|${input.amountCents}|${input.normalizedDescription}|${input.occurrenceIndex}`;
  return createHash('sha256').update(canonical).digest('hex');
}

export function buildImportItemNaturalKey(input: {
  bank: string;
  occurredOn: string;
  type: ImportBatchItemType;
  amountCents: number;
  description: string;
  occurrenceIndex: number;
}): string {
  return hashImportItemNaturalKeyFromNormalized({
    bank: input.bank,
    occurredOn: input.occurredOn,
    type: input.type,
    amountCents: input.amountCents,
    normalizedDescription: normalizeDescriptionForNaturalKey(input.description),
    occurrenceIndex: input.occurrenceIndex,
  });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildIsoDate(year: number, month: number, day: number): string | null {
  const fullYear = year < 100 ? 2000 + year : year;
  const iso = `${fullYear}-${pad2(month)}-${pad2(day)}`;
  return isValidIsoCalendarDate(iso) ? iso : null;
}

function detectDocumentYear(text: string, fallbackYear: number): number {
  const fullDateMatch = /\b\d{2}\/\d{2}\/(20\d{2})\b/.exec(text);
  if (fullDateMatch?.[1]) {
    return Number(fullDateMatch[1]);
  }
  const yearMatch = /\b(20[0-4]\d)\b/.exec(text);
  if (yearMatch?.[1]) {
    return Number(yearMatch[1]);
  }
  return fallbackYear;
}

function parseLeadingBrazilianDate(line: string, referenceYear: number): { occurredOn: string; rest: string } | null {
  const numericMatch = /^(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\s+(.+)$/.exec(line);
  if (numericMatch) {
    const day = Number(numericMatch[1]);
    const month = Number(numericMatch[2]);
    const year = numericMatch[3] ? Number(numericMatch[3]) : referenceYear;
    const occurredOn = buildIsoDate(year, month, day);
    if (occurredOn && numericMatch[4]) {
      return { occurredOn, rest: numericMatch[4].trim() };
    }
  }

  const namedMonthMatch = /^(\d{1,2})\s+(?:de\s+)?([a-zA-Z]{3})\b\.?\s+(.+)$/i.exec(line);
  if (namedMonthMatch?.[1] && namedMonthMatch[2] && namedMonthMatch[3]) {
    const month = PT_BR_MONTHS[namedMonthMatch[2].toLowerCase()];
    if (month) {
      const occurredOn = buildIsoDate(referenceYear, month, Number(namedMonthMatch[1]));
      if (occurredOn) {
        return { occurredOn, rest: namedMonthMatch[3].trim() };
      }
    }
  }

  return null;
}

function parseTrailingBrlAmount(
  text: string,
): { description: string; amountCents: number; sign: 'credit' | 'debit' | 'neutral' } | null {
  const match =
    /^(.*?)\s+(?:([+-])\s*(?:R\$\s*)?|(?:R\$\s*)([+-])?\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+),\d{2})(?:\s*([CD]))?$/i.exec(
      text,
    );
  if (!match?.[1] || !match[4]) {
    return null;
  }

  const description = normalizeSpaces(match[1].replace(/[-–—:|]+$/, ''));
  if (!description) {
    return null;
  }

  const cents = parseCurrencyInputToCents(match[4]);
  if (cents === null || cents <= 0) {
    return null;
  }

  const prefixSign = match[2] ?? match[3];
  const suffixFlag = match[5]?.toUpperCase();
  let sign: 'credit' | 'debit' | 'neutral' = 'neutral';
  if (prefixSign === '+' || suffixFlag === 'C') {
    sign = 'credit';
  } else if (prefixSign === '-' || suffixFlag === 'D') {
    sign = 'debit';
  }

  return { description, amountCents: cents, sign };
}

function inferItemType(
  documentType: ImportedDocumentType,
  description: string,
  sign: 'credit' | 'debit' | 'neutral',
): ImportBatchItemType {
  if (documentType === 'receipt') {
    return 'expense';
  }
  if (documentType === 'statement') {
    return sign === 'credit' ? 'income' : 'expense';
  }
  if (sign === 'credit') return 'income';
  if (sign === 'debit') return 'expense';
  return INCOME_KEYWORDS_REGEX.test(description) ? 'income' : 'expense';
}

function parseReceiptFallback(
  lines: string[],
  fullText: string,
  referenceYear: number,
  fallbackIsoDate: string,
): ExtractedCandidateItem[] {
  const dateMatch = /\b(\d{2})\/(\d{2})\/(\d{2,4})\b/.exec(fullText);
  let occurredOn = fallbackIsoDate;
  if (dateMatch?.[1] && dateMatch[2] && dateMatch[3]) {
    const parsed = buildIsoDate(Number(dateMatch[3]), Number(dateMatch[2]), Number(dateMatch[1]));
    if (parsed) occurredOn = parsed;
  } else {
    const shortMatch = /\b(\d{2})\/(\d{2})\b/.exec(fullText);
    if (shortMatch?.[1] && shortMatch[2]) {
      const parsed = buildIsoDate(referenceYear, Number(shortMatch[2]), Number(shortMatch[1]));
      if (parsed) occurredOn = parsed;
    }
  }

  let totalAmountCents: number | null = null;
  for (const line of lines) {
    if (/\b(valor\s+a\s+pagar|valor\s+pago|valor\s+total|total\s+r\$|total)\b/i.test(line)) {
      const amountMatch = /(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+),\d{2})/.exec(line);
      if (amountMatch?.[1]) {
        const cents = parseCurrencyInputToCents(amountMatch[1]);
        if (cents !== null && cents > 0) {
          totalAmountCents = cents;
        }
      }
    }
  }

  if (!totalAmountCents) {
    return [];
  }

  const merchantLine = lines.find(
    (line) =>
      line.length >= 3 &&
      !/^\d+$/.test(line) &&
      !/\b(cupom\s+fiscal|danfe|nf-e|nfc-e|cnpj|cpf|extrato|data|total|valor)\b/i.test(line),
  );

  return [
    {
      type: 'expense',
      description: merchantLine ? normalizeSpaces(merchantLine) : 'Compra em cupom fiscal',
      amountCents: totalAmountCents,
      occurredOn,
    },
  ];
}

export function parseFinancialLinesFromText(
  rawText: string,
  documentType: ImportedDocumentType,
  fallbackIsoDate: string = getTodayIsoDate(DEFAULT_TIMEZONE),
  sourceBank?: BankCode | null,
): DocumentExtractionOutput {
  const fallbackYear = Number(fallbackIsoDate.slice(0, 4)) || 2026;
  const referenceYear = detectDocumentYear(rawText, fallbackYear);
  const resolvedBank = detectSourceBank(rawText, sourceBank);
  const lines = rawText
    .split(/\r?\n/)
    .map(normalizeSpaces)
    .filter((line) => line.length > 0);

  const items: ExtractedCandidateItem[] = [];

  for (const line of lines) {
    if (documentType !== 'receipt' && SUMMARY_LINE_PATTERNS.some((pattern) => pattern.test(line))) {
      continue;
    }

    const dated = parseLeadingBrazilianDate(line, referenceYear);
    if (!dated) {
      continue;
    }

    const parsedAmount = parseTrailingBrlAmount(dated.rest);
    if (!parsedAmount) {
      continue;
    }

    items.push({
      type: inferItemType(documentType, parsedAmount.description, parsedAmount.sign),
      description: parsedAmount.description,
      amountCents: parsedAmount.amountCents,
      occurredOn: dated.occurredOn,
    });
  }

  if (items.length === 0 && documentType === 'receipt') {
    const receiptItems = parseReceiptFallback(lines, rawText, referenceYear, fallbackIsoDate);
    items.push(...receiptItems);
  }

  const dailyOccurrenceCounts = new Map<string, number>();
  const keyedItems: ExtractedCandidateItem[] = items.map((item) => {
    const normalizedDescription = normalizeDescriptionForNaturalKey(item.description);
    const bucketKey = `${resolvedBank}|${item.occurredOn}|${item.type}|${item.amountCents}|${normalizedDescription}`;
    const occurrenceIndex = (dailyOccurrenceCounts.get(bucketKey) ?? 0) + 1;
    dailyOccurrenceCounts.set(bucketKey, occurrenceIndex);

    return {
      ...item,
      importNaturalKey: hashImportItemNaturalKeyFromNormalized({
        bank: resolvedBank,
        occurredOn: item.occurredOn,
        type: item.type,
        amountCents: item.amountCents,
        normalizedDescription,
        occurrenceIndex,
      }),
    };
  });

  const warnings: string[] = [];
  if (keyedItems.length === 0) {
    warnings.push(
      'Nenhum lançamento foi identificado automaticamente neste PDF. Verifique se o documento possui texto selecionável.',
    );
  }

  return { items: keyedItems, warnings };
}

export interface DeterministicPdfExtractorOptions {
  maxPages?: number;
  timeoutMs?: number;
  maxTextChars?: number;
}

export class DeterministicPdfExtractor implements DocumentExtractorPort {
  private readonly maxPages: number;
  private readonly timeoutMs: number;
  private readonly maxTextChars: number;

  constructor(options: DeterministicPdfExtractorOptions = {}) {
    this.maxPages = options.maxPages ?? MAX_PDF_PAGES;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_EXTRACTION_TIMEOUT_MS;
    this.maxTextChars = options.maxTextChars ?? MAX_EXTRACTED_TEXT_CHARS;
  }

  public async extract(input: DocumentExtractionInput): Promise<DocumentExtractionOutput> {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const startedAt = Date.now();
    const hasTimedOut = () => timedOut || Date.now() - startedAt >= this.timeoutMs;
    const proxyRef: { current: Awaited<ReturnType<typeof getDocumentProxy>> | null } = {
      current: null,
    };

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        if (proxyRef.current) {
          void proxyRef.current.loadingTask.destroy().catch(() => undefined);
        }
        reject(
          new DocumentExtractionError(
            'A extração do PDF excedeu o tempo limite permitido. Tente novamente com um arquivo menor.',
          ),
        );
      }, this.timeoutMs);
    });

    try {
      const workPromise = (async () => {
        const pdfBytes = new Uint8Array(
          input.buffer.buffer.slice(input.buffer.byteOffset, input.buffer.byteOffset + input.buffer.byteLength),
        );
        const pdfProxy = await getDocumentProxy(pdfBytes);

        if (hasTimedOut()) {
          await pdfProxy.loadingTask.destroy().catch(() => undefined);
          throw new DocumentExtractionError(
            'A extração do PDF excedeu o tempo limite permitido. Tente novamente com um arquivo menor.',
          );
        }
        proxyRef.current = pdfProxy;

        if (pdfProxy.numPages > this.maxPages) {
          throw new DocumentExtractionError(
            `O PDF possui ${pdfProxy.numPages} páginas e excede o limite máximo de ${this.maxPages} páginas.`,
          );
        }

        const pageTexts: string[] = [];
        let totalChars = 0;

        for (let pageNumber = 1; pageNumber <= pdfProxy.numPages; pageNumber += 1) {
          if (hasTimedOut()) {
            throw new DocumentExtractionError(
              'A extração do PDF excedeu o tempo limite permitido. Tente novamente com um arquivo menor.',
            );
          }

          const page = await pdfProxy.getPage(pageNumber);
          const textContent = await page.getTextContent();
          const pageLines: string[] = [];
          let currentLine = '';

          for (const item of textContent.items) {
            if (!('str' in item)) continue;
            const piece = item.str;
            if (currentLine && piece && !currentLine.endsWith(' ') && !piece.startsWith(' ')) {
              currentLine += ' ';
            }
            currentLine += piece;
            if ('hasEOL' in item && item.hasEOL) {
              pageLines.push(currentLine);
              currentLine = '';
            }
          }
          if (currentLine) {
            pageLines.push(currentLine);
          }

          const pageText = pageLines.join('\n');
          totalChars += pageText.length;
          if (totalChars > this.maxTextChars) {
            throw new DocumentExtractionError(
              'O conteúdo textual extraído do PDF excede o limite máximo de memória permitido.',
            );
          }
          pageTexts.push(pageText);

          // Yield back to the event loop between pages so timers and concurrent requests stay responsive.
          await new Promise<void>((resolve) => setImmediate(resolve));
        }

        if (hasTimedOut()) {
          throw new DocumentExtractionError(
            'A extração do PDF excedeu o tempo limite permitido. Tente novamente com um arquivo menor.',
          );
        }

        const mergedText = pageTexts.join('\n');
        const fallbackIsoDate = input.referenceYear
          ? `${input.referenceYear}-01-01`
          : getTodayIsoDate(input.referenceTimeZone ?? DEFAULT_TIMEZONE);

        return parseFinancialLinesFromText(mergedText, input.documentType, fallbackIsoDate, input.sourceBank);
      })();

      void workPromise.catch(() => undefined);

      return await Promise.race([workPromise, timeoutPromise]);
    } catch (error) {
      if (error instanceof DocumentExtractionError) {
        throw error;
      }
      throw new DocumentExtractionError(
        'Não foi possível ler o conteúdo textual deste PDF. Verifique se o arquivo não está danificado ou protegido.',
      );
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      if (proxyRef.current) {
        await proxyRef.current.loadingTask.destroy().catch(() => undefined);
      }
    }
  }
}
