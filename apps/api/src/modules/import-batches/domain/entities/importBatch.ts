import type { ImportBatchStatus } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';

export const CANCELLABLE_BATCH_STATUSES = [
  'processing',
  'ready_for_review',
  'failed',
] as const satisfies readonly ImportBatchStatus[];

export const ABANDONED_BATCH_RETENTION_DAYS = 7;

export interface ImportBatchProps {
  id: string;
  ownerUserId: string;
  importedDocumentId: string;
  status: ImportBatchStatus;
  isDuplicateDocument: boolean;
  duplicateOfDocumentId: string | null;
  defaultFinancialAccountId: string | null;
  defaultCreditCardId: string | null;
  idempotencyKey: string | null;
  errorMessage: string | null;
  warnings: string[];
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class ImportBatch extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly importedDocumentId: string;
  public readonly status: ImportBatchStatus;
  public readonly isDuplicateDocument: boolean;
  public readonly duplicateOfDocumentId: string | null;
  public readonly defaultFinancialAccountId: string | null;
  public readonly defaultCreditCardId: string | null;
  public readonly idempotencyKey: string | null;
  public readonly errorMessage: string | null;
  public readonly warnings: string[];
  public readonly confirmedAt: Date | null;
  public readonly cancelledAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: ImportBatchProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.importedDocumentId = props.importedDocumentId;
    this.status = props.status;
    this.isDuplicateDocument = props.isDuplicateDocument;
    this.duplicateOfDocumentId = props.duplicateOfDocumentId;
    this.defaultFinancialAccountId = props.defaultFinancialAccountId;
    this.defaultCreditCardId = props.defaultCreditCardId;
    this.idempotencyKey = props.idempotencyKey;
    this.errorMessage = props.errorMessage;
    this.warnings = props.warnings;
    this.confirmedAt = props.confirmedAt;
    this.cancelledAt = props.cancelledAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    importedDocumentId: string;
    isDuplicateDocument: boolean;
    duplicateOfDocumentId: string | null;
    defaultFinancialAccountId: string | null;
    defaultCreditCardId: string | null;
    now: Date;
  }): ImportBatch {
    return new ImportBatch({
      id: '',
      ownerUserId: input.ownerUserId,
      importedDocumentId: input.importedDocumentId,
      status: 'processing',
      isDuplicateDocument: input.isDuplicateDocument,
      duplicateOfDocumentId: input.duplicateOfDocumentId,
      defaultFinancialAccountId: input.defaultFinancialAccountId,
      defaultCreditCardId: input.defaultCreditCardId,
      idempotencyKey: null,
      errorMessage: null,
      warnings: [],
      confirmedAt: null,
      cancelledAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: ImportBatchProps): ImportBatch {
    return new ImportBatch(props);
  }

  public isConfirmed(): boolean {
    return this.status === 'confirmed';
  }

  public isCancelled(): boolean {
    return this.status === 'cancelled';
  }

  public isReadyForReview(): boolean {
    return this.status === 'ready_for_review';
  }
}
