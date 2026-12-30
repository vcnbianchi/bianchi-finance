import { and, asc, eq, sql } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { parseDbSafeIntCount } from '../../../../shared/infrastructure/database/moneyColumn.js';
import type { ImportBatchItem } from '../../domain/entities/importBatchItem.js';
import type {
  ImportBatchItemRepository,
  ImportBatchItemUpdateFields,
} from '../../domain/repositories/importBatchItemRepository.js';
import { ImportBatchItemMapper } from '../mappers/importBatchMappers.js';
import { importBatchItems } from '../schema.js';

export class DrizzleImportBatchItemRepository implements ImportBatchItemRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByBatchAndOwner(batchId: string, ownerUserId: string): Promise<ImportBatchItem[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(importBatchItems)
      .where(and(eq(importBatchItems.importBatchId, batchId), eq(importBatchItems.ownerUserId, ownerUserId)))
      .orderBy(asc(importBatchItems.lineOrder));

    return rows.map((row) => ImportBatchItemMapper.toDomain(row));
  }

  public async findByIdAndBatchAndOwner(
    itemId: string,
    batchId: string,
    ownerUserId: string,
  ): Promise<ImportBatchItem | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(importBatchItems)
      .where(
        and(
          eq(importBatchItems.id, itemId),
          eq(importBatchItems.importBatchId, batchId),
          eq(importBatchItems.ownerUserId, ownerUserId),
        ),
      )
      .limit(1);

    return row ? ImportBatchItemMapper.toDomain(row) : null;
  }

  public async countByBatch(batchId: string): Promise<{ totalItemsCount: number; possibleDuplicatesCount: number }> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({
        totalItemsCount: sql<string>`COUNT(*)`,
        possibleDuplicatesCount: sql<string>`COUNT(*) FILTER (WHERE ${importBatchItems.possibleDuplicate} = true)`,
      })
      .from(importBatchItems)
      .where(eq(importBatchItems.importBatchId, batchId));

    return {
      totalItemsCount: parseDbSafeIntCount(row?.totalItemsCount),
      possibleDuplicatesCount: parseDbSafeIntCount(row?.possibleDuplicatesCount),
    };
  }

  public async createMany(items: readonly ImportBatchItem[]): Promise<ImportBatchItem[]> {
    if (items.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const inserted = await db
      .insert(importBatchItems)
      .values(
        items.map((item) => ({
          importBatchId: item.importBatchId,
          ownerUserId: item.ownerUserId,
          lineOrder: item.lineOrder,
          type: item.type,
          description: item.description,
          amountCents: item.amountCents,
          currencyCode: item.currencyCode,
          occurredOn: item.occurredOn,
          financialAccountId: item.financialAccountId,
          creditCardId: item.creditCardId,
          categoryId: item.categoryId,
          possibleDuplicate: item.possibleDuplicate,
          candidateTransactionId: item.candidateTransactionId,
          importNaturalKey: item.importNaturalKey,
          action: item.action,
          linkedTransactionId: item.linkedTransactionId,
          createdTransactionId: item.createdTransactionId,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })),
      )
      .returning();

    return inserted.map((row) => ImportBatchItemMapper.toDomain(row));
  }

  public async updateFields(itemId: string, fields: ImportBatchItemUpdateFields): Promise<ImportBatchItem> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db.update(importBatchItems).set(fields).where(eq(importBatchItems.id, itemId)).returning();

    return ImportBatchItemMapper.toDomain(updated!);
  }

  public async setCreatedTransactionId(itemId: string, createdTransactionId: string, updatedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.update(importBatchItems).set({ createdTransactionId, updatedAt }).where(eq(importBatchItems.id, itemId));
  }
}
