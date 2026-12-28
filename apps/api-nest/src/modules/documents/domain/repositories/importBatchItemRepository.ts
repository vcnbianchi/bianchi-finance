import type { ImportBatchItemAction, ImportBatchItemType } from '@bianchi-finance/shared';
import type { ImportBatchItem } from '../entities/importBatchItem.js';

export interface ImportBatchItemUpdateFields {
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  categoryId: string | null;
  possibleDuplicate: boolean;
  candidateTransactionId: string | null;
  action: ImportBatchItemAction;
  linkedTransactionId: string | null;
  updatedAt: Date;
}

export interface ImportBatchItemRepository {
  findByBatchAndOwner(batchId: string, ownerUserId: string): Promise<ImportBatchItem[]>;
  findByIdAndBatchAndOwner(
    itemId: string,
    batchId: string,
    ownerUserId: string,
  ): Promise<ImportBatchItem | null>;
  countByBatch(batchId: string): Promise<{ totalItemsCount: number; possibleDuplicatesCount: number }>;
  createMany(items: readonly ImportBatchItem[]): Promise<ImportBatchItem[]>;
  updateFields(itemId: string, fields: ImportBatchItemUpdateFields): Promise<ImportBatchItem>;
  setCreatedTransactionId(
    itemId: string,
    createdTransactionId: string,
    updatedAt: Date,
  ): Promise<void>;
}
