import type { ImportBatchItemType, ImportedDocumentType } from '@bianchi-finance/shared';

export interface ExtractedCandidateItem {
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  occurredOn: string;
}

export interface DocumentExtractionInput {
  buffer: Buffer;
  documentType: ImportedDocumentType;
  filename: string;
  referenceYear?: number;
}

export interface DocumentExtractionOutput {
  items: ExtractedCandidateItem[];
  warnings?: string[];
}

export class DocumentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentExtractionError';
  }
}

export interface DocumentExtractorPort {
  extract(input: DocumentExtractionInput): Promise<DocumentExtractionOutput>;
}
