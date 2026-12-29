import type { ImportedDocumentType } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';

export interface ImportedDocumentProps {
  id: string;
  ownerUserId: string;
  documentType: ImportedDocumentType;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  sha256Hash: string;
  deletedAt: Date | null;
  createdAt: Date;
}

export class ImportedDocument extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly documentType: ImportedDocumentType;
  public readonly originalFilename: string;
  public readonly mimeType: string;
  public readonly sizeBytes: number;
  public readonly storageKey: string;
  public readonly sha256Hash: string;
  public readonly deletedAt: Date | null;
  public readonly createdAt: Date;

  private constructor(props: ImportedDocumentProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.documentType = props.documentType;
    this.originalFilename = props.originalFilename;
    this.mimeType = props.mimeType;
    this.sizeBytes = props.sizeBytes;
    this.storageKey = props.storageKey;
    this.sha256Hash = props.sha256Hash;
    this.deletedAt = props.deletedAt;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    ownerUserId: string;
    documentType: ImportedDocumentType;
    originalFilename: string;
    sizeBytes: number;
    storageKey: string;
    sha256Hash: string;
    now: Date;
  }): ImportedDocument {
    return new ImportedDocument({
      id: '',
      ownerUserId: input.ownerUserId,
      documentType: input.documentType,
      originalFilename: input.originalFilename,
      mimeType: 'application/pdf',
      sizeBytes: input.sizeBytes,
      storageKey: input.storageKey,
      sha256Hash: input.sha256Hash,
      deletedAt: null,
      createdAt: input.now,
    });
  }

  public static reconstitute(props: ImportedDocumentProps): ImportedDocument {
    return new ImportedDocument(props);
  }

  public isDeleted(): boolean {
    return this.deletedAt !== null;
  }
}
