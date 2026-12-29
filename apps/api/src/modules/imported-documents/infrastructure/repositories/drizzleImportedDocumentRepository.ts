import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { ImportedDocument } from '../../domain/entities/importedDocument.js';
import type { ImportedDocumentRepository } from '../../domain/repositories/importedDocumentRepository.js';
import { ImportedDocumentMapper } from '../mappers/importedDocumentMapper.js';
import { importedDocuments } from '../schema.js';

export class DrizzleImportedDocumentRepository implements ImportedDocumentRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findById(id: string): Promise<ImportedDocument | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(importedDocuments)
      .where(eq(importedDocuments.id, id))
      .limit(1);

    return row ? ImportedDocumentMapper.toDomain(row) : null;
  }

  public async findByIds(ids: readonly string[]): Promise<ImportedDocument[]> {
    if (ids.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(importedDocuments)
      .where(inArray(importedDocuments.id, [...ids]));

    return rows.map((row) => ImportedDocumentMapper.toDomain(row));
  }

  public async findActiveByOwner(ownerUserId: string): Promise<ImportedDocument[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(importedDocuments)
      .where(
        and(eq(importedDocuments.ownerUserId, ownerUserId), isNull(importedDocuments.deletedAt)),
      )
      .orderBy(desc(importedDocuments.createdAt));

    return rows.map((row) => ImportedDocumentMapper.toDomain(row));
  }

  public async findActiveByIdAndOwner(
    id: string,
    ownerUserId: string,
  ): Promise<ImportedDocument | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(importedDocuments)
      .where(
        and(
          eq(importedDocuments.id, id),
          eq(importedDocuments.ownerUserId, ownerUserId),
          isNull(importedDocuments.deletedAt),
        ),
      )
      .limit(1);

    return row ? ImportedDocumentMapper.toDomain(row) : null;
  }

  public async findLatestByOwnerAndHash(
    ownerUserId: string,
    sha256Hash: string,
    excludeDocumentId?: string,
  ): Promise<ImportedDocument | null> {
    const db = this.unitOfWork.getExecutor();
    const conditions = [
      eq(importedDocuments.ownerUserId, ownerUserId),
      eq(importedDocuments.sha256Hash, sha256Hash),
    ];
    if (excludeDocumentId) {
      conditions.push(ne(importedDocuments.id, excludeDocumentId));
    }

    const [row] = await db
      .select()
      .from(importedDocuments)
      .where(and(...conditions))
      .orderBy(desc(importedDocuments.createdAt))
      .limit(1);

    return row ? ImportedDocumentMapper.toDomain(row) : null;
  }

  public async create(document: ImportedDocument): Promise<ImportedDocument> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(importedDocuments)
      .values({
        ownerUserId: document.ownerUserId,
        documentType: document.documentType,
        originalFilename: document.originalFilename,
        mimeType: document.mimeType,
        sizeBytes: document.sizeBytes,
        storageKey: document.storageKey,
        sha256Hash: document.sha256Hash,
        createdAt: document.createdAt,
      })
      .returning();

    return ImportedDocumentMapper.toDomain(inserted!);
  }

  public async markDeleted(id: string, ownerUserId: string, deletedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(importedDocuments)
      .set({ deletedAt })
      .where(
        and(
          eq(importedDocuments.id, id),
          eq(importedDocuments.ownerUserId, ownerUserId),
          isNull(importedDocuments.deletedAt),
        ),
      );
  }

  public async markDeletedById(id: string, deletedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(importedDocuments)
      .set({ deletedAt })
      .where(and(eq(importedDocuments.id, id), isNull(importedDocuments.deletedAt)));
  }

  public async deleteAllByOwnerReturningActiveStorageKeys(ownerUserId: string): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const deleted = await db
      .delete(importedDocuments)
      .where(eq(importedDocuments.ownerUserId, ownerUserId))
      .returning({
        storageKey: importedDocuments.storageKey,
        deletedAt: importedDocuments.deletedAt,
      });

    return deleted.filter((d) => d.deletedAt === null).map((d) => d.storageKey);
  }
}
