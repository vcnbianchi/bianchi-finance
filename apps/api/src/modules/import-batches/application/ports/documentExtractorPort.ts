import type { BankCode, ImportedDocumentType } from '@bianchi-finance/shared';
import type { ExtractedCandidateItem } from '../../domain/services/extractorValidation.js';

export type { ExtractedCandidateItem } from '../../domain/services/extractorValidation.js';

export interface DocumentExtractionInput {
  buffer: Buffer;
  documentType: ImportedDocumentType;
  filename: string;
  referenceYear?: number;
  referenceTimeZone?: string;
  sourceBank?: BankCode | null;
}

export interface DocumentExtractionOutput {
  items: ExtractedCandidateItem[];
  warnings?: string[];
}

export interface DocumentExtractorPort {
  extract(input: DocumentExtractionInput): Promise<DocumentExtractionOutput>;
}
