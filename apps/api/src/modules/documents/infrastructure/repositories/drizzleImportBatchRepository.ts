import type { ImportedDocumentType } from '@bianchi-finance/shared';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { getPgErrorCode } from '../../../../db/pgErrors.js';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { CANCELLABLE_BATCH_STATUSES, type ImportBatch } from '../../domain/entities/importBatch.js';
import type {
  ImportBatchRepository,
  ImportBatchSummaryRow,
  ImportBatchWithHeader,
} from '../../domain/repositories/importBatchRepository.js';
import { ImportBatchMapper } from '../mappers/documentMappers.js';
import { importBatchItems, importBatches, importedDocuments } from '../schema.js';

export class DrizzleImportBatchRepository implements ImportBatchRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByDocumentId(importedDocumentId: string): Promise<ImportBatch | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(importBatches)
      .where(eq(importBatches.importedDocumentId, importedDocumentId))
      .limit(1);

    return row ? ImportBatchMapper.toDomain(row) : null;
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<ImportBatch | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(importBatches)
      .where(and(eq(importBatches.id, id), eq(importBatches.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? ImportBatchMapper.toDomain(row) : null;
  }

  public async findByIdAndOwnerWithHeader(
    id: string,
    ownerUserId: string,
  ): Promise<ImportBatchWithHeader | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select({
        batch: importBatches,
        docId: importedDocuments.id,
        originalFilename: importedDocuments.originalFilename,
        documentType: importedDocuments.documentType,
        storageKey: importedDocuments.storageKey,
        deletedAt: importedDocuments.deletedAt,
      })
      .from(importBatches)
      .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
      .where(and(eq(importBatches.id, id), eq(importBatches.ownerUserId, ownerUserId)))
      .limit(1);

    if (!row) return null;

    return {
      batch: ImportBatchMapper.toDomain(row.batch),
      document: {
        id: row.docId,
        originalFilename: row.originalFilename,
        documentType: row.documentType as ImportedDocumentType,
        storageKey: row.storageKey,
        deletedAt: row.deletedAt,
      },
    };
  }

  public async findByIdForUpdateWithHeader(
    id: string,
    ownerUserId?: string,
  ): Promise<ImportBatchWithHeader | null> {
    const db = this.unitOfWork.getExecutor();
    const locked = ownerUserId
      ? await db
          .select({ id: importBatches.id })
          .from(importBatches)
          .where(and(eq(importBatches.id, id), eq(importBatches.ownerUserId, ownerUserId)))
          .for('update')
          .limit(1)
      : await db
          .select({ id: importBatches.id })
          .from(importBatches)
          .where(eq(importBatches.id, id))
          .for('update')
          .limit(1);

    if (locked.length === 0) return null;

    const [row] = await db
      .select({
        batch: importBatches,
        docId: importedDocuments.id,
        originalFilename: importedDocuments.originalFilename,
        documentType: importedDocuments.documentType,
        storageKey: importedDocuments.storageKey,
        deletedAt: importedDocuments.deletedAt,
      })
      .from(importBatches)
      .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
      .where(eq(importBatches.id, id))
      .limit(1);

    if (!row) return null;

    return {
      batch: ImportBatchMapper.toDomain(row.batch),
      document: {
        id: row.docId,
        originalFilename: row.originalFilename,
        documentType: row.documentType as ImportedDocumentType,
        storageKey: row.storageKey,
        deletedAt: row.deletedAt,
      },
    };
  }

  public async listSummariesByOwner(ownerUserId: string): Promise<ImportBatchSummaryRow[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({
        batch: importBatches,
        docId: importedDocuments.id,
        originalFilename: importedDocuments.originalFilename,
        documentType: importedDocuments.documentType,
        storageKey: importedDocuments.storageKey,
        deletedAt: importedDocuments.deletedAt,
        totalItemsCount: sql<string>`COUNT(${importBatchItems.id})`,
        possibleDuplicatesCount: sql<string>`COUNT(${importBatchItems.id}) FILTER (WHERE ${importBatchItems.possibleDuplicate} = true)`,
      })
      .from(importBatches)
      .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
      .leftJoin(importBatchItems, eq(importBatchItems.importBatchId, importBatches.id))
      .where(eq(importBatches.ownerUserId, ownerUserId))
      .groupBy(
        importBatches.id,
        importedDocuments.id,
        importedDocuments.originalFilename,
        importedDocuments.documentType,
        importedDocuments.storageKey,
        importedDocuments.deletedAt,
      )
      .orderBy(desc(importBatches.createdAt));

    return rows.map((row) => ({
      batch: ImportBatchMapper.toDomain(row.batch),
      document: {
        id: row.docId,
        originalFilename: row.originalFilename,
        documentType: row.documentType as ImportedDocumentType,
        storageKey: row.storageKey,
        deletedAt: row.deletedAt,
      },
      totalItemsCount: Number(row.totalItemsCount),
      possibleDuplicatesCount: Number(row.possibleDuplicatesCount),
    }));
  }

  public async findAbandonedBatchIds(cutoff: Date): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ id: importBatches.id })
      .from(importBatches)
      .where(
        and(
          inArray(importBatches.status, [...CANCELLABLE_BATCH_STATUSES]),
          lt(importBatches.createdAt, cutoff),
        ),
      );
    return rows.map((r) => r.id);
  }

  public async create(batch: ImportBatch): Promise<ImportBatch> {
    const db = this.unitOfWork.getExecutor();
    try {
      const [inserted] = await db
        .insert(importBatches)
        .values({
          ownerUserId: batch.ownerUserId,
          importedDocumentId: batch.importedDocumentId,
          status: batch.status,
          isDuplicateDocument: batch.isDuplicateDocument,
          duplicateOfDocumentId: batch.duplicateOfDocumentId,
          defaultFinancialAccountId: batch.defaultFinancialAccountId,
          defaultCreditCardId: batch.defaultCreditCardId,
          createdAt: batch.createdAt,
          updatedAt: batch.updatedAt,
        })
        .returning();

      return ImportBatchMapper.toDomain(inserted!);
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError(
          'Já existe um lote de importação criado para este documento.',
          'IMPORT_BATCH_ALREADY_EXISTS',
        );
      }
      throw error;
    }
  }

  public async markFailed(
    id: string,
    errorMessage: string,
    updatedAt: Date,
  ): Promise<ImportBatch> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(importBatches)
      .set({ status: 'failed', errorMessage, updatedAt })
      .where(eq(importBatches.id, id))
      .returning();

    return ImportBatchMapper.toDomain(updated!);
  }

  public async markReadyForReview(
    id: string,
    warnings: string[],
    updatedAt: Date,
  ): Promise<ImportBatch> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(importBatches)
      .set({ status: 'ready_for_review', warnings, updatedAt })
      .where(eq(importBatches.id, id))
      .returning();

    return ImportBatchMapper.toDomain(updated!);
  }

  public async markConfirmed(
    id: string,
    idempotencyKey: string,
    confirmedAt: Date,
  ): Promise<ImportBatch> {
    const db = this.unitOfWork.getExecutor();
    try {
      const [updated] = await db
        .update(importBatches)
        .set({
          status: 'confirmed',
          idempotencyKey,
          confirmedAt,
          updatedAt: confirmedAt,
        })
        .where(eq(importBatches.id, id))
        .returning();

      return ImportBatchMapper.toDomain(updated!);
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError(
          'Esta chave de idempotência já foi utilizada em outro lote de importação.',
          'IDEMPOTENCY_KEY_ALREADY_USED',
        );
      }
      throw error;
    }
  }

  public async markCancelledIfOpen(id: string, cancelledAt: Date): Promise<ImportBatch | null> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(importBatches)
      .set({
        status: 'cancelled',
        cancelledAt,
        updatedAt: cancelledAt,
      })
      .where(
        and(
          eq(importBatches.id, id),
          inArray(importBatches.status, [...CANCELLABLE_BATCH_STATUSES]),
        ),
      )
      .returning();

    return updated ? ImportBatchMapper.toDomain(updated) : null;
  }

  public async cancelOpenByDocumentId(
    importedDocumentId: string,
    ownerUserId: string,
    cancelledAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(importBatches)
      .set({
        status: 'cancelled',
        cancelledAt,
        updatedAt: cancelledAt,
      })
      .where(
        and(
          eq(importBatches.importedDocumentId, importedDocumentId),
          eq(importBatches.ownerUserId, ownerUserId),
          inArray(importBatches.status, [...CANCELLABLE_BATCH_STATUSES]),
        ),
      );
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(importBatches).where(eq(importBatches.ownerUserId, ownerUserId));
  }
}
