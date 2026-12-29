import { IMPORT_BATCH_ITEM_TYPES, isValidIsoCalendarDate, type ImportBatchItemType } from '@bianchi-finance/shared';
import { z } from 'zod';
import { UnprocessableEntityError } from '../../../../shared/domain/errors/domainError.js';

export const MAX_EXTRACTED_ITEMS = 500;
const MAX_AMOUNT_CENTS = 100_000_000_00; // R$ 100.000.000,00 sanity cap
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_WARNINGS = 10;
const MAX_WARNING_LENGTH = 240;

export interface ExtractedCandidateItem {
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  occurredOn: string;
  importNaturalKey?: string | null;
}

export class DocumentExtractionError extends UnprocessableEntityError {
  constructor(message: string) {
    super(message, 'DOCUMENT_EXTRACTION_FAILED');
  }
}

export function sanitizeExtractedText(raw: string, maxLength: number = MAX_DESCRIPTION_LENGTH): string {
  const withoutScripts = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b(?:javascript|vbscript|data):/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return withoutScripts.slice(0, maxLength).trim();
}

const rawCandidateSchema = z.object({
  type: z.enum(IMPORT_BATCH_ITEM_TYPES),
  description: z.string(),
  amountCents: z.number().finite().int().positive().max(MAX_AMOUNT_CENTS),
  occurredOn: z.string().refine(isValidIsoCalendarDate, {
    message: 'Invalid calendar date',
  }),
  importNaturalKey: z
    .string()
    .regex(/^[A-Za-z0-9_.:-]{16,128}$/)
    .nullable()
    .optional(),
});

const rawExtractionEnvelopeSchema = z.object({
  items: z.array(z.unknown()),
  warnings: z.array(z.unknown()).optional(),
});

export interface ValidatedExtractionResult {
  items: ExtractedCandidateItem[];
  warnings: string[];
  rejectedCount: number;
}

/**
 * Strictly validates and sanitizes any DocumentExtractorPort output (SEC-08 / Scenario 7).
 */
export function validateExtractionOutput(rawOutput: unknown): ValidatedExtractionResult {
  const envelope = rawExtractionEnvelopeSchema.safeParse(rawOutput);
  if (!envelope.success) {
    throw new DocumentExtractionError('O extrator retornou uma estrutura inválida para este documento.');
  }

  const warnings: string[] = [];
  for (const rawWarning of (envelope.data.warnings ?? []).slice(0, MAX_WARNINGS)) {
    if (typeof rawWarning === 'string') {
      const cleaned = sanitizeExtractedText(rawWarning, MAX_WARNING_LENGTH);
      if (cleaned) warnings.push(cleaned);
    }
  }

  let rawItems = envelope.data.items;
  if (rawItems.length > MAX_EXTRACTED_ITEMS) {
    warnings.push(
      `O documento continha mais de ${MAX_EXTRACTED_ITEMS} lançamentos; apenas os primeiros ${MAX_EXTRACTED_ITEMS} foram carregados para revisão.`,
    );
    rawItems = rawItems.slice(0, MAX_EXTRACTED_ITEMS);
  }

  const items: ExtractedCandidateItem[] = [];
  let rejectedCount = 0;

  for (const rawItem of rawItems) {
    const parsed = rawCandidateSchema.safeParse(rawItem);
    if (!parsed.success) {
      rejectedCount += 1;
      continue;
    }

    const sanitizedDescription = sanitizeExtractedText(parsed.data.description);
    if (!sanitizedDescription) {
      rejectedCount += 1;
      continue;
    }

    items.push({
      type: parsed.data.type,
      description: sanitizedDescription,
      amountCents: parsed.data.amountCents,
      occurredOn: parsed.data.occurredOn,
      ...(parsed.data.importNaturalKey ? { importNaturalKey: parsed.data.importNaturalKey } : {}),
    });
  }

  if (rejectedCount > 0) {
    warnings.push(
      `${rejectedCount} ${rejectedCount === 1 ? 'item com dados inválidos foi descartado' : 'itens com dados inválidos foram descartados'} durante a validação de segurança.`,
    );
  }

  return { items, warnings, rejectedCount };
}
